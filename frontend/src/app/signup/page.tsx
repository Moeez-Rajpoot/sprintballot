'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ErrorAlert, Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { INVALID_EMAIL_MESSAGE, isValidEmail } from '@/lib/email';
import { plainErrorMessage } from '@/lib/errors';

// The logo and the name at the top of the page.
function BrandMark() {
  return (
    <div className="auth-logo">
      <div className="auth-logo-icon">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M7 12.5l3 3 7-7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1>SprintBallot</h1>
      <p>Sprint governance dashboard</p>
    </div>
  );
}

// Sign-up creates a Project Manager account. Team members join through an invitation link instead.
export default function SignupPage() {
  const { signup } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Called when the form is sent: check the password, create the account, then go to the "enter your code" page.
  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!isValidEmail(email)) {
      setError(INVALID_EMAIL_MESSAGE);
      return;
    }

    if (password.length < 8) {
      setError('The password must have at least 8 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await signup(name.trim(), email.trim(), password);
      // The code was emailed. The next page asks for it, and only then is the account active.
      router.push(`/verify-email?email=${encodeURIComponent(email.trim())}`);
    } catch (err) {
      setError(plainErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth-box">
      <BrandMark />
      <div className="card">
        <h2 style={{ marginBottom: '0.25rem' }}>Create a PM account</h2>
        <p className="muted small" style={{ marginBottom: '1.25rem' }}>
          Team members do not sign up here. They receive an invitation link from their Project Manager.
        </p>
        <ErrorAlert message={error} testId="signup-error" />
        <form onSubmit={submit}>
          <Field id="signup-name" label="Your name">
            <input id="signup-name" type="text" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} data-testid="signup-name" />
          </Field>
          <Field id="signup-email" label="Email">
            <input id="signup-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="signup-email" />
          </Field>
          <Field id="signup-password" label="Password" hint="At least 8 characters.">
            <input id="signup-password" type="password" autoComplete="new-password" required minLength={8} value={password}
              onChange={(e) => setPassword(e.target.value)} aria-describedby="signup-password-hint" data-testid="signup-password" />
          </Field>
          <button type="submit" className="btn" style={{ width: '100%', marginTop: '0.25rem' }} disabled={busy} data-testid="signup-submit">
            {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p style={{ marginTop: '1.25rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.875rem' }}>
          Already have an account?{' '}
          <Link href="/login" style={{ fontWeight: 600 }}>Log in</Link>
        </p>
      </div>
    </div>
  );
}
