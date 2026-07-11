'use client';

import { CredentialBackendProvider } from '@/lib/CredentialBackendContext';
import { AppShell } from '@/features/AppShell';

export default function DemoPage() {
  return (
    <main className="demo-page">
      <section className="demo-story" aria-label="Rental proof-of-income demo story">
        <a className="demo-back" href="/">Back to landing</a>
        <h1>Ana wants to rent a R$2,000 apartment</h1>
        <p>
          The rental platform needs one fact: <strong>income &gt;= R$6,000</strong>. The flow below
          shows how an issuer signs income, the holder proves the threshold, and the verifier checks
          the public result without collecting Ana's payslip or salary history.
        </p>
        <div className="demo-steps" aria-label="Issuer Holder Verifier flow">
          <span>Issuer signs</span>
          <span>Holder proves</span>
          <span>Verifier checks</span>
        </div>
      </section>
      <CredentialBackendProvider>
        <AppShell />
      </CredentialBackendProvider>
    </main>
  );
}
