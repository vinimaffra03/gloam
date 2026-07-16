'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
import type { PublicVerificationRequestDTO } from '@gloam/domain';
import { formatBrlFromMinor } from '@/lib/brl';
import { HolderApiError, HolderRequestApiClient } from '@/lib/holder/HolderRequestApiClient';
import { holderUrlWithoutFragment, readHolderToken } from '@/lib/holder/holderToken';
import { InjectedMidnightWalletConnector } from '@/lib/holder/InjectedMidnightWalletConnector';
import { LocalnetHolderProofClient } from '@/lib/holder/LocalnetHolderProofClient';
import { WalletHolderProofClient } from '@/lib/holder/WalletHolderProofClient';
import { deriveHolderClaimKey } from '@/lib/holder/claim';
import type {
  HolderProofClient,
  HolderProofMode,
  WalletDescriptor,
} from '@/lib/holder/contracts';

type Phase =
  | 'loading'
  | 'ready'
  | 'wallet-selection'
  | 'proving'
  | 'indexing'
  | 'completion-pending'
  | 'verified'
  | 'expired'
  | 'revoked'
  | 'missing-token'
  | 'error';

const COMPLETE_TIMEOUT_MS = 90_000;

function proofMode(): HolderProofMode {
  return process.env.NODE_ENV === 'development'
    && process.env.NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE === 'localnet'
    ? 'localnet'
    : 'wallet';
}

function secureHolderSecret(): Uint8Array {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure browser randomness is unavailable.');
  return globalThis.crypto.getRandomValues(new Uint8Array(32));
}

function abortableDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function friendlyHolderError(error: unknown): string {
  if (error instanceof HolderApiError) {
    if (error.code === 'CHAIN_READ_UNAVAILABLE') return 'The Midnight indexer is temporarily unavailable. Try again shortly.';
    if (error.code === 'CLAIM_NOT_ACCEPTED') return 'This proof was not accepted for the request.';
    if (error.status === 401) return 'This private holder link is invalid or no longer available.';
    return error.message;
  }
  if (error instanceof DOMException && error.name === 'AbortError') return 'The private proof session was cancelled.';
  return error instanceof Error ? error.message : 'The proof could not be completed.';
}

function canRetryCompletion(error: unknown): boolean {
  return !(error instanceof HolderApiError)
    || error.code === 'CHAIN_READ_UNAVAILABLE'
    || error.code === 'API_UNAVAILABLE';
}

interface ProductHolderFlowProps {
  requestId: string;
}

export function ProductHolderFlow({ requestId }: ProductHolderFlowProps) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('Opening the private verification request...');
  const [request, setRequest] = useState<PublicVerificationRequestDTO | null>(null);
  const [wallets, setWallets] = useState<WalletDescriptor[]>([]);
  const [walletConnector] = useState(() => new InjectedMidnightWalletConnector());
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [completionRetryAvailable, setCompletionRetryAvailable] = useState(false);
  const [tokenReady, setTokenReady] = useState(false);
  const tokenRef = useRef<string | null | undefined>(undefined);
  const tokenRequestIdRef = useRef(requestId);
  const apiRef = useRef<HolderRequestApiClient | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const proofClientRef = useRef<HolderProofClient | null>(null);

  useLayoutEffect(() => {
    if (tokenRequestIdRef.current !== requestId) {
      tokenRequestIdRef.current = requestId;
      tokenRef.current = undefined;
      setTokenReady(false);
    }
    if (tokenRef.current === undefined) {
      tokenRef.current = readHolderToken(window.location.hash);
      window.history.replaceState(
        window.history.state,
        '',
        holderUrlWithoutFragment(window.location),
      );
    }
    setTokenReady(true);
  }, [requestId]);

  useEffect(() => {
    if (!tokenReady) return;
    const token = tokenRef.current;
    if (!token) {
      setPhase('missing-token');
      setMessage('This page needs the private holder link created by the verifier.');
      return;
    }
    const holderToken = token;

    const controller = new AbortController();
    abortRef.current = controller;
    let active = true;
    async function loadRequest(): Promise<void> {
      try {
        const api = new HolderRequestApiClient(requestId, holderToken);
        apiRef.current = api;
        const metadata = await api.getRequest(controller.signal);
        if (!active) return;
        setRequest(metadata);
        if (metadata.status === 'expired') {
          setPhase('expired');
          setMessage('This verification request has expired. Ask the verifier for a new link.');
        } else if (metadata.status === 'revoked') {
          setPhase('revoked');
          setMessage('This verification request was revoked by the verifier.');
        } else if (metadata.status === 'verified') {
          setPhase('verified');
          setMessage('This eligibility proof is already verified.');
        } else if (metadata.claimKey !== null) {
          setPhase('indexing');
          setMessage('Checking the Midnight indexer for an earlier proof...');
          try {
            const completion = await api.complete(controller.signal);
            if (!active) return;
            if (completion.outcome === 'verified') {
              setVerifiedAt(completion.verifiedAt);
              setPhase('verified');
              setMessage('Proof verified. The verifier can now see the eligibility result.');
            } else {
              setCompletionRetryAvailable(true);
              setPhase('completion-pending');
              setMessage('An earlier proof is still waiting for the Midnight indexer. Check again shortly.');
            }
          } catch (error) {
            if (!active || controller.signal.aborted) return;
            setCompletionRetryAvailable(canRetryCompletion(error));
            setPhase('error');
            setMessage(friendlyHolderError(error));
          }
        } else {
          setPhase('ready');
          setMessage('The request is ready. Your private credential stays in this proof session.');
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setPhase('error');
        setMessage(friendlyHolderError(error));
      }
    }
    void loadRequest();

    return () => {
      active = false;
      controller.abort();
      abortRef.current = null;
      void proofClientRef.current?.dispose();
      proofClientRef.current = null;
      apiRef.current = null;
    };
  }, [requestId, tokenReady]);

  async function startProof(): Promise<void> {
    if (proofMode() === 'wallet') {
      try {
        const available = await walletConnector.listWallets();
        if (available.length === 0) throw new Error('No Midnight wallet was found. Install or unlock a compatible wallet and try again.');
        if (available.length > 1) {
          setWallets(available);
          setPhase('wallet-selection');
          setMessage('Choose the wallet that will generate this private proof.');
          return;
        }
        await runProof(available[0]!.id);
      } catch (error) {
        setPhase('error');
        setMessage(friendlyHolderError(error));
      }
      return;
    }
    await runProof();
  }

  async function runProof(walletId?: string): Promise<void> {
    const metadata = request;
    const api = apiRef.current;
    const controller = abortRef.current;
    if (!metadata || !api || !controller || controller.signal.aborted) return;

    let userSecret: Uint8Array | null = null;
    let proofClient: HolderProofClient | null = null;
    let proofSubmitted = false;
    try {
      let wallet = null;
      if (proofMode() === 'wallet') {
        if (!walletId) throw new Error('Choose a wallet to continue.');
        setPhase('proving');
        setMessage('Connecting to the selected Midnight wallet...');
        wallet = await walletConnector.connect(walletId);
      }

      userSecret = secureHolderSecret();
      setPhase('proving');
      setMessage('Deriving a request-specific private claim...');
      const claimKey = deriveHolderClaimKey(userSecret, metadata.requestScope);
      const attestation = await api.issueSandboxAttestation(claimKey, controller.signal);
      if (proofMode() === 'localnet') {
        proofClient = new LocalnetHolderProofClient(userSecret);
      } else {
        if (!wallet) throw new Error('The selected wallet could not be connected.');
        proofClient = new WalletHolderProofClient(wallet, userSecret);
      }
      proofClientRef.current = proofClient;
      const proof = await proofClient.prove(metadata, attestation, {
        signal: controller.signal,
        onProgress: (progress) => {
          setPhase('proving');
          setMessage(progress);
        },
      });
      if (proof.claimKey !== claimKey) throw new Error('The generated proof does not match this request.');
      proofSubmitted = true;
      setCompletionRetryAvailable(true);
      await waitForCompletion(api, controller);
    } catch (error) {
      if (!controller.signal.aborted) {
        setCompletionRetryAvailable(proofSubmitted && canRetryCompletion(error));
        setPhase('error');
        setMessage(
          proofSubmitted
            ? friendlyHolderError(error)
            : `${friendlyHolderError(error)} Ask the verifier for a new private link before trying another proof.`,
        );
      }
    } finally {
      await proofClient?.dispose();
      if (proofClientRef.current === proofClient) proofClientRef.current = null;
      userSecret?.fill(0);
    }
  }

  async function waitForCompletion(
    api: HolderRequestApiClient,
    controller: AbortController,
  ): Promise<void> {
    const deadline = Date.now() + COMPLETE_TIMEOUT_MS;
    for (;;) {
      setPhase('indexing');
      setMessage('Proof submitted. Waiting for the Midnight indexer...');
      const completion = await api.complete(controller.signal);
      if (completion.outcome === 'verified') {
        setCompletionRetryAvailable(false);
        setVerifiedAt(completion.verifiedAt);
        setPhase('verified');
        setMessage('Proof verified. The verifier can now see the eligibility result.');
        return;
      }
      if (Date.now() >= deadline) {
        throw new Error('The proof was submitted, but the indexer is taking longer than expected.');
      }
      await abortableDelay(completion.retryAfterMs, controller.signal);
    }
  }

  async function retryCompletion(): Promise<void> {
    const api = apiRef.current;
    const controller = abortRef.current;
    if (!api || !controller || controller.signal.aborted) return;
    try {
      await waitForCompletion(api, controller);
    } catch (error) {
      if (!controller.signal.aborted) {
        setCompletionRetryAvailable(canRetryCompletion(error));
        setPhase('error');
        setMessage(friendlyHolderError(error));
      }
    }
  }

  const isBusy = phase === 'loading' || phase === 'proving' || phase === 'indexing';
  const isError = phase === 'error' || phase === 'missing-token';

  return (
    <main className="product-holder-page">
      <header className="product-holder-header">
        <a className="portal-wordmark" href="/">Gloam</a>
        <span><LockKeyhole size={14} aria-hidden="true" /> Private proof session</span>
      </header>

      <section className="product-holder-shell" aria-busy={isBusy}>
        <div className="product-holder-heading">
          <p className="portal-eyebrow">Income eligibility</p>
          <h1>Prove the threshold, not your income</h1>
          <p>The verifier receives an eligibility result. Your raw amount and source document are not collected.</p>
        </div>

        {request && (
          <dl className="product-holder-request" aria-label="Verification request">
            <div><dt>Required threshold</dt><dd>{formatBrlFromMinor(request.thresholdMinor)} / month</dd></div>
            <div><dt>Credential</dt><dd>Monthly income, BRL</dd></div>
            <div><dt>Provider</dt><dd>Sandbox employer #{request.providerId}</dd></div>
          </dl>
        )}

        <section className={`product-holder-status product-holder-status-${phase}`} aria-labelledby="proof-status-title">
          <div className="product-holder-status-icon" aria-hidden="true">
            {isBusy ? <LoaderCircle className="product-holder-spinner" /> : phase === 'verified' ? <CheckCircle2 /> : isError ? <AlertTriangle /> : <Fingerprint />}
          </div>
          <div>
            <p className="portal-eyebrow">Proof status</p>
            <h2 id="proof-status-title">
              {phase === 'verified' ? 'Verified' : phase === 'wallet-selection' ? 'Choose a wallet' : phase === 'ready' ? 'Ready to prove' : phase === 'completion-pending' ? 'Proof submitted' : isError ? 'Unable to continue' : 'Private verification'}
            </h2>
            {isError ? (
              <p className="product-holder-live" role="alert" aria-live="polite">{message}</p>
            ) : (
              <p className="product-holder-live" role="status" aria-live="polite">{message}</p>
            )}
            {verifiedAt && <p className="product-holder-timestamp">Verified {new Date(verifiedAt).toLocaleString('en-US')}</p>}
          </div>
        </section>

        {phase === 'ready' && (
          <button className="portal-button portal-button-primary product-holder-primary" type="button" onClick={() => void startProof()}>
            <ShieldCheck size={18} aria-hidden="true" /> Generate proof <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}

        {(phase === 'error' || phase === 'completion-pending') && completionRetryAvailable && (
          <button className="portal-button portal-button-primary product-holder-primary" type="button" onClick={() => void retryCompletion()}>
            <RefreshCw size={18} aria-hidden="true" /> Check verification again
          </button>
        )}

        {phase === 'wallet-selection' && (
          <fieldset className="product-holder-wallets">
            <legend>Choose a wallet</legend>
            {wallets.map((wallet) => (
              <button key={wallet.id} type="button" onClick={() => void runProof(wallet.id)}>
                <WalletCards size={19} aria-hidden="true" />
                <span><strong>{wallet.name}</strong><small>{wallet.rdns} | API {wallet.apiVersion}</small></span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ))}
          </fieldset>
        )}

        <div className="product-holder-privacy">
          <div><KeyRound size={17} aria-hidden="true" /><span><strong>Request-scoped</strong> A new private claim key is derived for this request.</span></div>
          <div><ShieldCheck size={17} aria-hidden="true" /><span><strong>Minimal disclosure</strong> Raw income is REDACTED. Documents are NOT COLLECTED.</span></div>
        </div>
      </section>
    </main>
  );
}
