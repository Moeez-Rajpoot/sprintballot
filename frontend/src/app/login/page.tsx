'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ErrorAlert, Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { IS_MOCK } from '@/lib/config';
import { ApiError, plainErrorMessage } from '@/lib/errors';

const features = [
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'On-chain voting',
    desc: 'Proposals and ballots are recorded on the local blockchain.',
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Team voting',
    desc: 'Each linked wallet gets one ballot per proposal.',
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M13 10V3L4 14h7v7l9-11h-7z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
    title: 'Sprint planning',
    desc: 'Builds the sprint backlog by vote rank, dependencies, and capacity.',
  },
];

function HeroPanel() {
  return (
    <div className="auth-hero">
      <div className="auth-hero-content">
        <div className="auth-hero-logo">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect width="24" height="24" rx="6" fill="white" fillOpacity="0.15"/>
            <path d="M7 12.5l3 3 7-7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span>SprintBallot</span>
        </div>
        <h2 className="auth-hero-heading">
          Agile backlog voting,<br />recorded on-chain.
        </h2>
        <p className="auth-hero-sub">
          Review sprint proposals, cast team votes with a wallet, and generate a dependency-aware sprint plan.
        </p>
        <ul className="auth-feature-list">
          {features.map((f) => (
            <li key={f.title} className="auth-feature-item">
              <span className="auth-feature-icon">{f.icon}</span>
              <div>
                <strong>{f.title}</strong>
                <p>{f.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="auth-hero-orb auth-hero-orb-1" aria-hidden="true" />
      <div className="auth-hero-orb auth-hero-orb-2" aria-hidden="true" />
    </div>
  );
}

function LoginForm() {
  const { login, resendCode } = useAuth();
  const router = useRouter();
  // Redirect target requested before login.
  const pageAfterLogin = useSearchParams().get('next');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);

      // Restrict redirect to relative paths within the app.
      let destination = '/dashboard';
      if (pageAfterLogin && pageAfterLogin.startsWith('/')) {
        destination = pageAfterLogin;
      }
      router.push(destination);
    } catch (err) {
      // The password was right but the email was never confirmed: send a fresh code and ask for it.
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        try {
          await resendCode(email.trim());
        } catch {
          // Too soon after the last code, or the mail failed. The next page lets the person ask again.
        }
        router.push(`/verify-email?email=${encodeURIComponent(email.trim())}`);
        return;
      }
      setError(plainErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth-split">
      <HeroPanel />
      <div className="auth-form-panel">
        <div className="auth-form-inner">
          <div className="auth-form-header">
            <h1>Welcome back</h1>
            <p>Sign in to your SprintBallot account</p>
          </div>
          <ErrorAlert message={error} testId="login-error" />
          <form onSubmit={submit} className="auth-form">
            <Field id="login-email" label="Email address">
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="login-email"
              />
            </Field>
            <Field id="login-password" label="Password">
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="login-password"
              />
            </Field>
            <button
              type="submit"
              className="btn auth-submit-btn"
              disabled={busy}
              data-testid="login-submit"
            >
              {busy ? (
                <>
                  <span className="loading-spinner" style={{ marginRight: '0.5rem' }} />
                  Signing in…
                </>
              ) : 'Sign in'}
            </button>
          </form>
          <p className="auth-switch-link">
            New project manager?{' '}
            <Link href="/signup" data-testid="link-signup">Create an account</Link>
          </p>
          {IS_MOCK && (
            <div className="auth-demo-box">
              <p className="auth-demo-label">Demo accounts</p>
              <p><code>moeez@example.com</code> — Project Manager</p>
              <p><code>arjun@example.com</code> — Team Member</p>
              <p>Password: <code>Passw0rd!</code></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginForm /></Suspense>;
}
