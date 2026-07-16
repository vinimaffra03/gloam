'use client';

import { RotateCcw, TriangleAlert } from 'lucide-react';

export default function VerifierError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="portal-error" role="alert">
      <TriangleAlert size={24} aria-hidden="true" />
      <h1>Verifier workspace unavailable</h1>
      <p>We could not load this view. Check the local API and try again.</p>
      <button className="portal-button portal-button-secondary" type="button" onClick={reset}>
        <RotateCcw size={16} aria-hidden="true" /> Try again
      </button>
    </section>
  );
}
