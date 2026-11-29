'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { ErrorAlert, Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { IS_MOCK } from '@/lib/config';
import { plainErrorMessage } from '@/lib/errors';
import { MOCK_CODE } from '@/lib/mock/mockApi';

const RESEND_WAIT_SECONDS = 30;

// The page after sign up: the person types the 6-digit code from the email. A right code activates the account.
function VerifyForm() {
  const { verifyEmail, resendCode } = useAuth();
  const router = useRouter();
  const email = useSearchParams().get('email') ?? '';
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(RESEND_WAIT_SECONDS); // a code was just sent, so asking again must wait

  // Counts down once per second until a new code may be requested.
  useEffect(() => {
    if (waitSeconds <= 0) {
      return;
    }
    const timer = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await verifyEmail(email, code.trim());
      router.push('/dashboard');
    } catch (err) {
      setError(plainErrorMessage(err));
      setBusy(false);
    }
  }

  async function sendNewCode() {
    setError(null);
    setNotice(null);
    try {
      await resendCode(email);
      setNotice('A new code was sent. Check your inbox (and the spam folder).');
      setWaitSeconds(RESEND_WAIT_SECONDS);
    } catch (err) {
      setError(plainErrorMessage(err));
    }
  }

  if (!email) {
    return (
      <div className="auth-box">
        <div className="card">
          <h2>Confirm your email</h2>
          <p className="muted small">No email address was given. <Link href="/signup">Start with the sign up page</Link>.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-box">
      <div className="card">
        <h2 style={{ marginBottom: '0.25rem' }}>Confirm your email</h2>
        <p className="muted small" style={{ marginBottom: '1.25rem' }}>
          We sent a 6-digit code to <strong>{email}</strong>. Enter it below to activate your account. The code is valid for 15 minutes.
        </p>
        {IS_MOCK && <p className="muted small" data-testid="mock-code-hint">Demo mode, no email is sent. The code is {MOCK_CODE}.</p>}
        <ErrorAlert message={error} testId="verify-error" />
        {notice && <p className="muted small" data-testid="verify-notice">{notice}</p>}
        <form onSubmit={submit}>
          <Field id="verify-code" label="Confirmation code">
            <input
              id="verify-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              data-testid="verify-code"
            />
          </Field>
          <button type="submit" className="btn" style={{ width: '100%', marginTop: '0.25rem' }} disabled={busy || code.length !== 6} data-testid="verify-submit">
            {busy ? 'Checking…' : 'Activate account'}
          </button>
        </form>
        <p style={{ marginTop: '1.25rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.875rem' }}>
          Did not get it?{' '}
          <button type="button" className="link-button" onClick={sendNewCode} disabled={waitSeconds > 0} data-testid="verify-resend">
            {waitSeconds > 0 ? `Send a new code (${waitSeconds}s)` : 'Send a new code'}
          </button>
        </p>
        <p style={{ marginTop: '0.5rem', textAlign: 'center', color: 'var(--muted)', fontSize: '0.875rem' }}>
          <Link href="/signup">Use a different email</Link>
        </p>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyForm />
    </Suspense>
  );
}
