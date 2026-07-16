import Link from 'next/link';
import { ArrowLeft, Calendar, Fingerprint, KeyRound, ShieldCheck } from 'lucide-react';
import { notFound } from 'next/navigation';
import { RevokeRequestForm } from '@/features/portal/RevokeRequestForm';
import { StatusBadge } from '@/features/portal/StatusBadge';
import { formatCreatedAt, formatProtocolDate } from '@/features/portal/format';
import { formatBrlFromMinor } from '@/lib/brl';
import {
  createAuthenticatedVerificationApiClient,
  VerificationApiError,
} from '@/lib/verificationApi';
import { revokeRequestAction } from '../actions';

export default async function VerificationRequestDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const api = await createAuthenticatedVerificationApiClient();
  let request;
  try {
    request = await api.getRequest(id);
  } catch (error) {
    if (error instanceof VerificationApiError && error.status === 404) notFound();
    throw error;
  }
  const verifiedAt = request.verifiedAt;

  return (
    <>
      <Link className="portal-back-link" href="/verifier"><ArrowLeft size={15} aria-hidden="true" /> Requests</Link>
      <section className="portal-page-heading portal-page-heading-detail">
        <div>
          <p className="portal-eyebrow">Request {request.id.slice(0, 8)}</p>
          <div className="portal-title-status">
            <h1>{formatBrlFromMinor(request.thresholdMinor)} monthly threshold</h1>
            <StatusBadge status={request.status} />
          </div>
          <p>Public verification metadata for this request-scoped claim.</p>
        </div>
        {request.status === 'pending' && (
          <RevokeRequestForm action={revokeRequestAction} requestId={request.id} />
        )}
      </section>

      <div className="portal-detail-grid">
        <section className="portal-detail-section" aria-labelledby="public-metadata-title">
          <div className="portal-section-heading portal-section-heading-bordered">
            <div>
              <h2 id="public-metadata-title">Public metadata</h2>
              <p>Expected values used to evaluate the future proof.</p>
            </div>
            <Fingerprint size={19} aria-hidden="true" />
          </div>
          <dl className="portal-metadata-list">
            <div><dt>Credential type</dt><dd>Monthly income, BRL</dd></div>
            <div><dt>Required threshold</dt><dd>{formatBrlFromMinor(request.thresholdMinor)}</dd></div>
            <div><dt>Provider ID</dt><dd><code>{request.providerId}</code></dd></div>
            <div><dt>Valid until</dt><dd>{formatProtocolDate(request.validUntil)}</dd></div>
            <div><dt>Verified at</dt><dd>{verifiedAt ? formatCreatedAt(verifiedAt) : 'Not verified yet'}</dd></div>
            <div><dt>Created</dt><dd>{formatCreatedAt(request.createdAt)}</dd></div>
          </dl>
        </section>

        <section className="portal-detail-section" aria-labelledby="privacy-boundary-title">
          <div className="portal-section-heading portal-section-heading-bordered">
            <div>
              <h2 id="privacy-boundary-title">Privacy boundary</h2>
              <p>Sensitive source data stays outside the verifier.</p>
            </div>
            <ShieldCheck size={19} aria-hidden="true" />
          </div>
          <dl className="portal-privacy-list">
            <div><dt>Raw monthly value</dt><dd><span className="portal-private-label">REDACTED</span></dd></div>
            <div><dt>Payslip or bank document</dt><dd><span className="portal-private-label portal-private-label-neutral">NOT COLLECTED</span></dd></div>
            <div><dt>Holder secret</dt><dd><span className="portal-private-label portal-private-label-neutral">NOT COLLECTED</span></dd></div>
          </dl>
        </section>
      </div>

      <section className="portal-technical" aria-labelledby="technical-title">
        <div className="portal-section-heading portal-section-heading-bordered">
          <div>
            <h2 id="technical-title">Request identifiers</h2>
            <p>Protocol metadata for audit and support.</p>
          </div>
          <KeyRound size={19} aria-hidden="true" />
        </div>
        <dl className="portal-code-list">
          <div><dt>Request ID</dt><dd><code>{request.id}</code></dd></div>
          <div><dt>Request scope</dt><dd><code>{request.requestScope}</code></dd></div>
          <div><dt>Claim key</dt><dd><code>{request.claimKey ?? 'Not bound yet'}</code></dd></div>
        </dl>
        <p className="portal-technical-note"><Calendar size={14} aria-hidden="true" /> Expiry is enforced by the request lifecycle.</p>
      </section>
    </>
  );
}
