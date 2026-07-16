import type { VerificationStatus } from '@gloam/domain';
import Link from 'next/link';
import { ArrowUpRight, FilePlus2, Inbox } from 'lucide-react';
import { StatusBadge } from '@/features/portal/StatusBadge';
import { formatBrlFromMinor } from '@/lib/brl';
import { formatCreatedAt, formatProtocolDate, statusLabel } from '@/features/portal/format';
import { createAuthenticatedVerificationApiClient } from '@/lib/verificationApi';

const STATUSES: VerificationStatus[] = ['pending', 'verified', 'expired', 'revoked'];

export default async function VerifierDashboard({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const api = await createAuthenticatedVerificationApiClient();
  const [requests, me] = await Promise.all([api.listRequests(), api.getMe()]);
  const query = await searchParams;
  const activeStatus = STATUSES.find((status) => status === query.status) ?? null;
  const visibleRequests = activeStatus
    ? requests.filter((request) => request.status === activeStatus)
    : requests;
  const counts = Object.fromEntries(
    STATUSES.map((status) => [status, requests.filter((request) => request.status === status).length]),
  ) as Record<VerificationStatus, number>;

  return (
    <>
      <section className="portal-page-heading">
        <div>
          <p className="portal-eyebrow">{me.organization.name}</p>
          <h1>Verification requests</h1>
          <p>Track monthly BRL threshold checks across your invited workspace.</p>
        </div>
        <Link className="portal-button portal-button-primary" href="/verifier/new">
          <FilePlus2 size={17} aria-hidden="true" />
          <span>New request</span>
        </Link>
      </section>

      <section className="portal-filters" aria-labelledby="status-filters-title">
        <h2 id="status-filters-title" className="sr-only">Status filters</h2>
        <Link href="/verifier" aria-current={activeStatus === null ? 'page' : undefined}>
          <span>All</span><strong>{requests.length}</strong>
        </Link>
        {STATUSES.map((status) => (
          <Link
            key={status}
            href={`/verifier?status=${status}`}
            aria-current={activeStatus === status ? 'page' : undefined}
          >
            <span>{statusLabel(status)}</span><strong>{counts[status]}</strong>
          </Link>
        ))}
      </section>

      <section className="portal-list" aria-labelledby="request-list-title">
        <div className="portal-section-heading">
          <div>
            <h2 id="request-list-title">Latest 50 requests</h2>
            <p>{activeStatus ? `${statusLabel(activeStatus)} requests` : 'All lifecycle states'}</p>
          </div>
          <span>{visibleRequests.length} shown</span>
        </div>

        {visibleRequests.length === 0 ? (
          <div className="portal-empty">
            <Inbox size={27} aria-hidden="true" />
            <h3>{requests.length === 0 ? 'No requests yet' : 'No requests match this status'}</h3>
            <p>{requests.length === 0 ? 'Create the first monthly threshold request for this workspace.' : 'Choose another lifecycle filter.'}</p>
            {requests.length === 0 && (
              <Link className="portal-button portal-button-secondary" href="/verifier/new">Create request</Link>
            )}
          </div>
        ) : (
          <div className="portal-table-wrap">
            <table className="portal-table">
              <thead>
                <tr>
                  <th scope="col">Request</th>
                  <th scope="col">Threshold</th>
                  <th scope="col">Status</th>
                  <th scope="col">Valid until</th>
                  <th scope="col">Created</th>
                  <th scope="col"><span className="sr-only">Open request</span></th>
                </tr>
              </thead>
              <tbody>
                {visibleRequests.map((request) => (
                  <tr key={request.id}>
                    <td><code title={request.id}>{request.id.slice(0, 8)}</code></td>
                    <td className="portal-table-strong">{formatBrlFromMinor(request.thresholdMinor)}</td>
                    <td><StatusBadge status={request.status} /></td>
                    <td>{formatProtocolDate(request.validUntil)}</td>
                    <td>{formatCreatedAt(request.createdAt)}</td>
                    <td>
                      <Link className="portal-row-action" href={`/verifier/${request.id}`} aria-label={`Open request ${request.id}`}>
                        <span>Open</span><ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
