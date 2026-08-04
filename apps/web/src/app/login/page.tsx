import type { Metadata } from 'next';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { LoginForm } from '@/features/portal/LoginForm';

export const metadata: Metadata = { title: 'Sign in - Gloam' };

export default function LoginPage() {
  return (
    <main className="portal-login-page">
      <section className="portal-auth-panel" aria-labelledby="login-title">
        <a className="portal-wordmark" href="/" aria-label="Gloam home">Gloam</a>
        <div className="portal-auth-heading">
          <span className="portal-auth-icon" aria-hidden="true"><LockKeyhole size={21} /></span>
          <div>
            <p className="portal-eyebrow">Verifier access</p>
            <h1 id="login-title">Sign in to your workspace</h1>
          </div>
        </div>
        <p className="portal-auth-copy">
          Access is invitation-only. Use your approved work email to receive a one-time sign-in link.
        </p>
        <LoginForm />
        <p className="portal-security-note">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>No password is stored by Gloam.</span>
        </p>
      </section>
    </main>
  );
}
