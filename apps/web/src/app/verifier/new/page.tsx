import Link from 'next/link';
import { ArrowLeft, CalendarClock, ShieldCheck } from 'lucide-react';
import { CreateRequestForm } from '@/features/portal/CreateRequestForm';
import { createRequestAction } from '../actions';

export default function NewVerificationRequestPage() {
  return (
    <div className="portal-narrow">
      <Link className="portal-back-link" href="/verifier"><ArrowLeft size={15} aria-hidden="true" /> Requests</Link>
      <section className="portal-page-heading portal-page-heading-compact">
        <div>
          <p className="portal-eyebrow">New request</p>
          <h1>Set the eligibility threshold</h1>
          <p>Create a monthly BRL requirement for one private verification.</p>
        </div>
      </section>

      <section className="portal-form-section" aria-labelledby="request-details-title">
        <div className="portal-section-heading portal-section-heading-bordered">
          <div>
            <h2 id="request-details-title">Request details</h2>
            <p>Only public verification metadata is configured here.</p>
          </div>
          <CalendarClock size={19} aria-hidden="true" />
        </div>
        <CreateRequestForm action={createRequestAction} />
      </section>

      <aside className="portal-inline-note">
        <ShieldCheck size={17} aria-hidden="true" />
        <p><strong>Privacy boundary:</strong> source documents and raw monthly values are never collected in this portal.</p>
      </aside>
    </div>
  );
}
