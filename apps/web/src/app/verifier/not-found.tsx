import Link from 'next/link';
import { ArrowLeft, SearchX } from 'lucide-react';

export default function VerificationRequestNotFound() {
  return (
    <section className="portal-error">
      <SearchX size={24} aria-hidden="true" />
      <h1>Request not found</h1>
      <p>The request does not exist or is outside your workspace.</p>
      <Link className="portal-button portal-button-secondary" href="/verifier">
        <ArrowLeft size={16} aria-hidden="true" /> Back to requests
      </Link>
    </section>
  );
}
