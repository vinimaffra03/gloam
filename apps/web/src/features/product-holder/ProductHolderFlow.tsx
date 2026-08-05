'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import {
  captureHolderToken,
  consumeBootstrappedHolderToken,
} from '@/lib/holder/holderToken';
import { InjectedMidnightWalletConnector } from '@/lib/holder/InjectedMidnightWalletConnector';
import { preflightLocalnetHolder } from '@/lib/holder/holderPreflight';
import {
  clearHolderSessionReferences,
  prepareHolderProofSession,
  shouldRetainPreparedProofSession,
  type PreparedHolderProofSession,
} from '@/lib/holder/proofSession';
import { resolveProductProofMode } from '@/lib/holder/proofMode';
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
  return resolveProductProofMode(
    process.env.NEXT_PUBLIC_GLOAM_PRODUCT_PROOF_MODE,
    process.env.NODE_ENV,
  );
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

function canRetryProof(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return false;
  const message = error instanceof Error ? error.message : String(error);
  return !/(below.*threshold|did not satisfy|does not match|invalid result|already (?:been )?(?:proven|cleared)|attestation.*mismatch|claim.*not accepted)/i.test(message);
}

interface ProductHolderFlowProps {
  requestId: string;
}

export function ProductHolderFlow({ requestId }: ProductHolderFlowProps) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('Opening the private verification request...');
  const [request, setRequest] = useState<PublicVerificationRequestDTO | null>(null);
  const [wallets, setWallets] = useState<WalletDescriptor[]>([]);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [completionRetryAvailable, setCompletionRetryAvailable] = useState(false);
  const [proofRetryAvailable, setProofRetryAvailable] = useState(false);
  const [tokenReady, setTokenReady] = useState(false);
  const tokenRef = useRef<string | null | undefined>(undefined);
  const tokenRequestIdRef = useRef(requestId);
  const apiRef = useRef<HolderRequestApiClient | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const proofClientRef = useRef<HolderProofClient | null>(null);
  const preparedProofRef = useRef<PreparedHolderProofSession | null>(null);
  const walletConnectorRef = useRef<InjectedMidnightWalletConnector | null>(null);
  const clearSession = useCallback(async () => {
    const prepared = preparedProofRef.current;
    preparedProofRef.current = null;
    try {
      await clearHolderSessionReferences({
        token: tokenRef,
        api: apiRef,
        wallet: walletConnectorRef,
        proof: proofClientRef,
        abort: abortRef,
      });
    } finally {
      prepared?.userSecret.fill(0);
    }
  }, []);

  useLayoutEffect(() => {
    if (tokenRequestIdRef.current !== requestId) {
      void clearSession();
      tokenRequestIdRef.current = requestId;
      tokenRef.current = undefined;
      setTokenReady(false);
    }
    if (tokenRef.current === undefined) {
      const bootstrapped = consumeBootstrappedHolderToken(window);
      tokenRef.current = bootstrapped === undefined
        ? captureHolderToken(window.location, window.history)
        : bootstrapped;
    }
    setTokenReady(true);
  }, [clearSession, requestId]);

  useEffect(() => {
    if (!tokenReady) return;
    const token = tokenRef.current;
    if (!token) {
      setPhase('missing-token');
      setMessage('This page needs the private holder link created by the verifier.');
      void clearSession();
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
          await clearSession();
        } else if (metadata.status === 'revoked') {
          setPhase('revoked');
          setMessage('This verification request was revoked by the verifier.');
          await clearSession();
        } else if (metadata.status === 'verified') {
          setPhase('verified');
          setMessage('This eligibility proof is already verified.');
          await clearSession();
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
              await clearSession();
            } else {
              setCompletionRetryAvailable(false);
              setPhase('error');
              setMessage('This link was reopened and its private proof state is no longer available. Ask the verifier for a new request.');
              await clearSession();
            }
          } catch (error) {
            if (!active || controller.signal.aborted) return;
            setCompletionRetryAvailable(canRetryCompletion(error));
            setPhase('error');
            setMessage(friendlyHolderError(error));
          }
        } else {
          if (proofMode() === 'disabled') {
            setPhase('error');
            setMessage('Private proofs are not enabled in this deployment.');
          } else {
            setPhase('ready');
            setMessage('The request is ready. Your private credential stays in this proof session.');
          }
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setPhase('error');
        setMessage(friendlyHolderError(error));
        if (error instanceof HolderApiError && error.status === 401) await clearSession();
      }
    }
    void loadRequest();

    return () => {
      active = false;
      if (abortRef.current === controller) void clearSession();
      else controller.abort();
    };
  }, [clearSession, requestId, tokenReady]);

  async function startProof(): Promise<void> {
    const mode = proofMode();
    if (mode === 'disabled') {
      setPhase('error');
      setMessage('Private proofs are not enabled in this deployment.');
      return;
    }
    if (mode === 'wallet') {
      const controller = abortRef.current;
      if (!controller || controller.signal.aborted) return;
      try {
        const walletConnector = walletConnectorRef.current ?? new InjectedMidnightWalletConnector();
        walletConnectorRef.current = walletConnector;
        const available = await walletConnector.listWallets(controller.signal);
        if (available.length === 0) throw new Error('No Midnight wallet was found. Install or unlock a compatible wallet and try again.');
        if (available.length > 1) {
          setWallets(available);
          setPhase('wallet-selection');
          setMessage('Choose the wallet that will generate this private proof.');
          return;
        }
        await runProof(available[0]!.id);
      } catch (error) {
        if (controller.signal.aborted) return;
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

    let proofSubmitted = false;
    let claimBound = preparedProofRef.current !== null;
    try {
      setPhase('proving');
      const mode = proofMode();
      if (mode === 'disabled') throw new Error('Private proofs are not enabled in this deployment.');
      if (mode === 'wallet' && !walletId && !preparedProofRef.current) {
        throw new Error('Choose a wallet to continue.');
      }
      setMessage(mode === 'wallet'
        ? 'Checking the selected wallet and Midnight services...'
        : 'Checking the Midnight local proof service...');

      const prepared = preparedProofRef.current ?? (mode === 'localnet'
        ? await prepareHolderProofSession({
            request: metadata,
            preflight: () => preflightLocalnetHolder(fetch.bind(globalThis), controller.signal),
            loadAdapter: async () => {
              const [{ deriveHolderClaimKey }, { LocalnetHolderProofClient }] = await Promise.all([
                import('@/lib/holder/claim'),
                import('@/lib/holder/LocalnetHolderProofClient'),
              ]);
              return {
                deriveClaimKey: deriveHolderClaimKey,
                createClient: (_preflight: void, secret: Uint8Array) => new LocalnetHolderProofClient(secret),
              };
            },
            createSecret: secureHolderSecret,
            issueAttestation: async (claimKey) => {
              const attestation = await api.issueSandboxAttestation(claimKey, controller.signal);
              claimBound = true;
              return attestation;
            },
          })
        : await prepareHolderProofSession({
            request: metadata,
            preflight: () => {
              const walletConnector = walletConnectorRef.current ?? new InjectedMidnightWalletConnector();
              walletConnectorRef.current = walletConnector;
              return walletConnector.preflight(walletId!, controller.signal);
            },
            loadAdapter: async () => {
              const [{ deriveHolderClaimKey }, { WalletHolderProofClient }] = await Promise.all([
                import('@/lib/holder/claim'),
                import('@/lib/holder/WalletHolderProofClient'),
              ]);
              return {
                deriveClaimKey: deriveHolderClaimKey,
                createClient: (preflight, secret: Uint8Array) => new WalletHolderProofClient(preflight, secret),
              };
            },
            createSecret: secureHolderSecret,
            issueAttestation: async (claimKey) => {
              const attestation = await api.issueSandboxAttestation(claimKey, controller.signal);
              claimBound = true;
              return attestation;
            },
          }));
      preparedProofRef.current = prepared;
      proofClientRef.current = prepared.proofClient;
      const proof = await prepared.proofClient.prove(metadata, prepared.attestation, {
        signal: controller.signal,
        onProgress: (progress) => {
          setPhase('proving');
          setMessage(progress);
        },
      });
      if (proof.claimKey !== prepared.claimKey) throw new Error('The generated proof does not match this request.');
      proofSubmitted = true;
      setProofRetryAvailable(false);
      setCompletionRetryAvailable(true);
      await releasePreparedProofSession(prepared);
      await waitForCompletion(api, controller);
    } catch (error) {
      if (!controller.signal.aborted) {
        const retainPrepared = shouldRetainPreparedProofSession({
          claimBound,
          proofSubmitted,
          aborted: controller.signal.aborted,
          retryable: canRetryProof(error),
        }) && preparedProofRef.current !== null;
        setProofRetryAvailable(retainPrepared);
        setCompletionRetryAvailable(proofSubmitted && canRetryCompletion(error));
        setPhase('error');
        setMessage(
          proofSubmitted
            ? friendlyHolderError(error)
            : retainPrepared
              ? `${friendlyHolderError(error)} Your private session is still open; retry with the same request claim.`
              : claimBound
                ? `${friendlyHolderError(error)} Ask the verifier for a new private link before trying another proof.`
              : friendlyHolderError(error),
        );
        if (!retainPrepared) await releasePreparedProofSession(preparedProofRef.current);
      }
    }
  }

  async function releasePreparedProofSession(
    prepared: PreparedHolderProofSession | null,
  ): Promise<void> {
    if (!prepared) return;
    if (preparedProofRef.current === prepared) preparedProofRef.current = null;
    if (proofClientRef.current === prepared.proofClient) proofClientRef.current = null;
    await prepared.proofClient.dispose();
    prepared.userSecret.fill(0);
  }

  async function retryProof(): Promise<void> {
    if (!preparedProofRef.current) return;
    setProofRetryAvailable(false);
    await runProof();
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
        await clearSession();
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

        {phase === 'error' && proofRetryAvailable && (
          <button className="portal-button portal-button-primary product-holder-primary" type="button" onClick={() => void retryProof()}>
            <RefreshCw size={18} aria-hidden="true" /> Retry proof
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
