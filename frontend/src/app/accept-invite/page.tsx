'use client';
// The page a person sees when they open the invitation link from their email.
// A new person chooses a password. A person who already has an account types the password they already have.
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Alert, ErrorAlert, Field, Loading } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { plainErrorMessage } from '@/lib/errors';

function AcceptInvite() {
  // The secret token is the part of the link after "?token=".
  const token = useSearchParams().get('token') || '';
  const router = useRouter();
  const { acceptInvite } = useAuth();

  // Ask the back end who this invitation is for (the project name, the name and email of the person).
  const info = useLoad(() => getApi().invitationInfo(token), [token]);

  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <div className="auth-box">
        <Alert kind="error" testId="invite-invalid">This invitation link is missing its token.</Alert>
      </div>
    );
  }

  if (info.loading) {
    return <Loading />;
  }

  if (info.error || !info.data) {
    return (
      <div className="auth-box">
        <Alert kind="error" testId="invite-invalid">{info.error || 'This invitation is not valid.'}</Alert>
      </div>
    );
  }

  const invite = info.data;

  // True when the person already has an account (they joined another project before).
  // Then they do not make a new password: they type the one they have.
  const existing = invite.existingAccount === true;

  // Called when the person presses the button.
  async function submit(event: FormEvent) {
    event.preventDefault();

    // Check the passwords before asking the back end.
    if (!existing && password.length < 8) {
      setError('The password must have at least 8 characters.');
      return;
    }
    if (!existing && password !== again) {
      setError('The two passwords are not the same.');
      return;
    }
    if (existing && !password) {
      setError('Enter the password of your SprintBallot account.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await acceptInvite(token, password);
      router.push('/dashboard');
    } catch (err) {
      setError(plainErrorMessage(err));
      setBusy(false);
    }
  }

  // The text on the button.
  let buttonText = 'Create account and join';
  if (existing) {
    buttonText = 'Join the project';
  }
  if (busy) {
    buttonText = 'Please wait...';
  }

  return (
    <div className="auth-box">
      <div className="card">
        <h1>Join {invite.projectName}</h1>

        {existing ? (
          <p className="muted" data-testid="invite-existing">
            Hello {invite.name}. You already have a SprintBallot account with this email, so you do not need a new password.
            Enter your current password to join this project as a Team Member.
          </p>
        ) : (
          <p className="muted">
            Hello {invite.name}. Choose a password to create your Team Member account. Your Project Manager never sees it.
          </p>
        )}

        <dl className="kv" style={{ marginBottom: '1rem' }}>
          <dt>Project</dt>
          <dd data-testid="invite-project">{invite.projectName}</dd>
          <dt>Email</dt>
          <dd data-testid="invite-email">{invite.email}</dd>
          <dt>Link valid until</dt>
          <dd>{formatDateTime(invite.expiresAt)}</dd>
        </dl>

        <ErrorAlert message={error} testId="invite-error" />

        <form onSubmit={submit}>
          {existing ? (
            <Field id="invite-password" label="Your current password" hint="The password you already use to log in to SprintBallot.">
              <input
                id="invite-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-describedby="invite-password-hint"
                data-testid="invite-password"
              />
            </Field>
          ) : (
            <>
              <Field id="invite-password" label="Password" hint="At least 8 characters.">
                <input
                  id="invite-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-describedby="invite-password-hint"
                  data-testid="invite-password"
                />
              </Field>
              <Field id="invite-password2" label="Repeat password">
                <input
                  id="invite-password2"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={again}
                  onChange={(event) => setAgain(event.target.value)}
                  data-testid="invite-password-repeat"
                />
              </Field>
            </>
          )}

          <button type="submit" className="btn" disabled={busy} data-testid="invite-submit">
            {buttonText}
          </button>
        </form>
      </div>
    </div>
  );
}

// useSearchParams needs a Suspense wrapper in Next.js.
export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<Loading />}>
      <AcceptInvite />
    </Suspense>
  );
}
