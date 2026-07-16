export default function VerifierLoading() {
  return (
    <div className="portal-loading" role="status" aria-live="polite" aria-label="Loading verifier workspace">
      <div className="portal-skeleton portal-skeleton-title" />
      <div className="portal-skeleton portal-skeleton-filters" />
      <div className="portal-skeleton portal-skeleton-table" />
      <span className="sr-only">Loading verifier workspace...</span>
    </div>
  );
}
