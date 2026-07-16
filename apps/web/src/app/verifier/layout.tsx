import type { ReactNode } from 'react';
import Link from 'next/link';
import { LogOut, ShieldCheck } from 'lucide-react';
import { signOutAction } from './actions';
import { requireVerifierSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function VerifierLayout({ children }: { children: ReactNode }) {
  const session = await requireVerifierSession();

  return (
    <div className="portal-page">
      <header className="portal-header">
        <div className="portal-header-inner">
          <Link className="portal-wordmark" href="/verifier" aria-label="Gloam verifier workspace">Gloam</Link>
          <nav className="portal-nav" aria-label="Verifier workspace">
            <Link href="/verifier">Requests</Link>
            <Link href="/verifier/new">New request</Link>
          </nav>
          <div className="portal-account">
            <span className="portal-account-email" title={session.email ?? 'Invited operator'}>
              {session.email ?? 'Invited operator'}
            </span>
            <form action={signOutAction}>
              <button className="portal-icon-button" type="submit" aria-label="Sign out" title="Sign out">
                <LogOut size={17} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="portal-trust-strip">
        <div><ShieldCheck size={14} aria-hidden="true" /> Private proof-of-income verifier</div>
      </div>
      <main className="portal-main">{children}</main>
    </div>
  );
}
