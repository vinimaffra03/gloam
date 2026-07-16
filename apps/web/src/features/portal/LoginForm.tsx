'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

const GENERIC_RESPONSE = 'If this email is invited, a secure sign-in link is on its way.';

export function LoginForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    if (!email) return;

    setPending(true);
    setMessage('');
    try {
      const supabase = getBrowserSupabaseClient();
      if (supabase) {
        await supabase.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}${'/auth/callback'}`,
          },
        });
      }
    } finally {
      setPending(false);
      setMessage(GENERIC_RESPONSE);
    }
  }

  return (
    <form className="portal-auth-form" onSubmit={submit} aria-busy={pending}>
      <div className="portal-field">
        <label htmlFor="email">Work email</label>
        <div className="portal-input-with-icon">
          <Mail size={17} aria-hidden="true" />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="operator@company.com"
            required
            disabled={pending}
          />
        </div>
      </div>
      <button className="portal-button portal-button-primary" type="submit" disabled={pending}>
        <span>{pending ? 'Sending sign-in link...' : 'Send magic link'}</span>
        <ArrowRight size={17} aria-hidden="true" />
      </button>
      <p className="portal-form-status" role="status" aria-live="polite">
        {message}
      </p>
    </form>
  );
}
