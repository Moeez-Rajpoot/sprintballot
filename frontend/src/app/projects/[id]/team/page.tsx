'use client';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LinkWalletButton } from '@/components/LinkWalletButton';
import { Alert, Badge, ErrorAlert, Field, Loading } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { useToast } from '@/context/ToastContext';
import { useWallet } from '@/context/WalletContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { INVALID_EMAIL_MESSAGE, isValidEmail } from '@/lib/email';
import { plainErrorMessage } from '@/lib/errors';
import { formatDateTime, roleLabel, shortHex } from '@/lib/format';
import type { Invitation, PendingInvitation } from '@/lib/types';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg,#2563EB,#0D9488)',
  'linear-gradient(135deg,#7C3AED,#2563EB)',
  'linear-gradient(135deg,#0D9488,#059669)',
  'linear-gradient(135deg,#DB2777,#7C3AED)',
  'linear-gradient(135deg,#EA580C,#EAB308)',
  'linear-gradient(135deg,#0369A1,#2563EB)',
  'linear-gradient(135deg,#DC2626,#DB2777)',
  'linear-gradient(135deg,#059669,#0D9488)',
];

// Turns a text into a number between 0 and `length - 1`. The same text always gives the same number,
// so a person always gets the same avatar colour.
function hashIdx(text: string, length: number): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0; // ">>> 0" keeps the number positive
  }
  return hash % length;
}

// "Arjun Rajput" -> "AR"
function getInitials(name: string): string {
  const firstLetters = name.split(/\s+/).map((word) => word[0]);
  return firstLetters.join('').slice(0, 2).toUpperCase();
}

export default function TeamPage() {
  const { id } = useParams<{ id: string }>();
  const { isPm } = useProject();
  const { user } = useAuth();
  const { session } = useWallet();
  const members = useLoad(() => getApi().listMembers(id), [id]);

  // The invitations that were sent and not accepted yet. Only the Project Manager can see them.
  const pendingInvitations = useLoad(async () => {
    if (!isPm) {
      return [];
    }
    return getApi().listInvitations(id);
  }, [id, isPm]);

  const toast = useToast();

  // The pending invitation the manager wants to cancel (the confirmation dialog is open while this is set).
  const [invitationToCancel, setInvitationToCancel] = useState<PendingInvitation | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The Project Manager sends an invitation. On success the invitation link is shown on the page.
  async function sendInvite(event: FormEvent) {
    event.preventDefault();
    setInvite(null);

    if (!isValidEmail(email)) {
      setError(INVALID_EMAIL_MESSAGE);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const createdInvitation = await getApi().createInvitation(id, { name: name.trim(), email: email.trim() });
      setInvite(createdInvitation);
      setName('');
      setEmail('');
      await pendingInvitations.reload(); // the new invitation appears in the pending list
    } catch (err) {
      setError(plainErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // The manager confirmed in the dialog: delete the invitation, so its link stops working.
  async function cancelInvitation() {
    if (!invitationToCancel) {
      return;
    }
    setCancelling(true);
    try {
      await getApi().cancelInvitation(id, invitationToCancel.id);
      toast.show({
        kind: 'success',
        testId: 'invite-cancelled',
        message: `The invitation for ${invitationToCancel.email} was cancelled. Its link no longer works.`,
      });
      setInvitationToCancel(null);
      await pendingInvitations.reload();
    } catch (err) {
      setInvitationToCancel(null);
      toast.show({
        kind: 'error',
        testId: 'invite-cancel-error',
        title: 'Could not cancel the invitation',
        message: plainErrorMessage(err),
      });
      await pendingInvitations.reload(); // it may already have been accepted, so show the real state
    } finally {
      setCancelling(false);
    }
  }

  const walletLinked = !!user?.walletAddress;

  let walletCardClass = 'wallet-status-card wallet-status-missing';
  if (walletLinked) {
    walletCardClass = 'wallet-status-card wallet-status-linked';
  }

  return (
    <>
      {/* Your wallet: shows if a wallet is linked to your account */}
      <div className={walletCardClass} aria-labelledby="my-wallet">
        <div className="wallet-status-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/>
            <path d="M16 11.5a1 1 0 1 0 0-1 1 1 0 0 0 0 1z"/>
          </svg>
        </div>
        <div className="wallet-status-body">
          <h2 id="my-wallet" className="wallet-status-title">Your wallet</h2>
          {walletLinked ? (
            <p className="wallet-status-addr" data-testid="my-wallet-linked">
              <span className="wallet-dot wallet-dot-on" />
              {user.walletAddress}
            </p>
          ) : (
            <p className="wallet-status-hint" data-testid="my-wallet-missing">
              No wallet linked — only members with a wallet can join a voter list.
              {!session && ' Pick a Dev wallet in the bar above first.'}
            </p>
          )}
        </div>
        <div className="wallet-status-action">
          <LinkWalletButton />
        </div>
      </div>

      {/* Members */}
      <section aria-labelledby="members" style={{ margin: '1.25rem 0' }}>
        <div className="team-section-header">
          <h2 id="members" className="team-section-title">Members</h2>
          {members.data && (
            <span className="team-count-chip">
              {members.data.length} member{members.data.length !== 1 ? 's' : ''}
              {' · '}
              {members.data.filter((m) => m.walletAddress).length} wallets linked
            </span>
          )}
        </div>
        {members.loading && <Loading />}
        <ErrorAlert message={members.error} />
        {members.data && (
          <ul className="member-grid">
            {members.data.map((m) => {
              const isPmRole = m.role === 'PROJECT_MANAGER';
              const isMe = m.userId === user?.id;
              const gradient = AVATAR_GRADIENTS[hashIdx(m.userId, AVATAR_GRADIENTS.length)];
              return (
                <li key={m.userId} className={`member-profile-card${isMe ? ' member-card-me' : ''}`} data-testid="member-row">
                  {/* top colour strip matching avatar gradient */}
                  <div className="member-profile-strip" style={{ background: gradient }} aria-hidden="true" />

                  <div className="member-profile-body">
                    <div className="member-profile-avatar" style={{ background: gradient }}>
                      {getInitials(m.name)}
                    </div>

                    <span className="member-profile-name">{m.name}</span>

                    <div className="member-profile-badges">
                      <span className={`member-role-badge ${isPmRole ? 'member-role-pm' : 'member-role-member'}`}>
                        {isPmRole && (
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                          </svg>
                        )}
                        {roleLabel(m.role)}
                      </span>
                      {isMe && <span className="member-you-chip">you</span>}
                    </div>

                    <span className="member-email">{m.email}</span>

                    <div className="member-profile-wallet">
                      {m.walletAddress ? (
                        <span className="member-wallet-linked" data-testid="wallet-linked" title={m.walletAddress}>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>
                          {shortHex(m.walletAddress, 6, 4)}
                        </span>
                      ) : (
                        <span className="member-wallet-missing" data-testid="wallet-not-linked">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                          No wallet
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Invite */}
      {isPm && (
        <section className="invite-card" aria-labelledby="invite-title">
          <div className="invite-card-header">
            <div className="invite-card-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                <line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>
              </svg>
            </div>
            <div>
              <h2 id="invite-title" className="invite-card-title">Invite a team member</h2>
              <p className="invite-card-sub">They get a one-time link valid for 72 hours and choose their own password (or use the one they already have).</p>
            </div>
          </div>
          <ErrorAlert message={error} testId="invite-form-error" />
          {invite && (
            <Alert kind={invite.emailError ? 'warning' : 'success'} testId="invite-result">
              {invite.emailSent ? (
                <span data-testid="invite-emailed">
                  Invitation emailed to <strong>{invite.email}</strong>. The link is valid for 72 hours.
                </span>
              ) : (
                <>
                  {invite.emailError ? (
                    <span data-testid="invite-email-error">{invite.emailError}</span>
                  ) : (
                    <>Invitation created for <strong>{invite.email}</strong>. Send them this link:</>
                  )}
                </>
              )}
              {invite.existingAccount && (
                <div data-testid="invite-existing-note" style={{ marginTop: '0.3rem' }}>
                  They already have a SprintBallot account, so they join with their existing password and do not create a new one.
                </div>
              )}
              {invite.inviteUrl && (
                <div className="mono" data-testid="invite-url" style={{ marginTop: '0.4rem', wordBreak: 'break-all', fontSize: '0.82rem' }}>{invite.inviteUrl}</div>
              )}
            </Alert>
          )}
          <form onSubmit={sendInvite} className="invite-form">
            <div className="grid two">
              <Field id="invite-name" label="Name">
                <input id="invite-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} data-testid="invite-name" placeholder="e.g. Alice Smith" />
              </Field>
              <Field id="invite-email-input" label="Email">
                <input id="invite-email-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="invite-email-input" placeholder="alice@example.com" />
              </Field>
            </div>
            <button type="submit" className="btn" disabled={busy} data-testid="invite-send">
              {busy ? 'Sending…' : 'Send invitation'}
            </button>
          </form>
        </section>
      )}

      {/* "Are you sure?" before an invitation is cancelled */}
      <ConfirmDialog
        open={invitationToCancel !== null}
        danger
        title={<>Cancel the invitation for {invitationToCancel?.name}?</>}
        confirmLabel="Cancel invitation"
        cancelLabel="Keep it"
        busy={cancelling}
        onConfirm={() => void cancelInvitation()}
        onCancel={() => setInvitationToCancel(null)}
        testId="cancel-invite-dialog"
      >
        <p>
          The link that was sent to <strong>{invitationToCancel?.email}</strong> will stop working right away,
          and they will not be able to join with it.
        </p>
        <p>You can invite them again later with a new link.</p>
      </ConfirmDialog>

      {/* Invitations that were sent and are waiting to be accepted (Project Manager only) */}
      {isPm && pendingInvitations.data && pendingInvitations.data.length > 0 && (
        <section className="pending-invites" aria-labelledby="pending-invites-title" data-testid="pending-invites">
          <div className="pending-invites-header">
            <h2 id="pending-invites-title" className="pending-invites-title">Pending invitations</h2>
            <span className="team-count-chip" data-testid="pending-invites-count">
              {pendingInvitations.data.length} waiting
            </span>
          </div>
          <p className="pending-invites-sub">
            These people were invited but have not accepted yet. They disappear from this list when the person joins.
          </p>
          <ul className="pending-invites-list">
            {pendingInvitations.data.map((pending) => (
              <li key={pending.id} className="pending-invites-row" data-testid="pending-invite-row">
                <div className="pending-invites-person">
                  <span className="pending-invites-name">{pending.name}</span>
                  <span className="pending-invites-email">{pending.email}</span>
                </div>
                <div className="pending-invites-status">
                  {pending.expired ? (
                    <Badge tone="bad" testId="pending-invite-state">Expired</Badge>
                  ) : (
                    <Badge tone="warn" testId="pending-invite-state">Invitation sent · waiting</Badge>
                  )}
                  <span className="pending-invites-date">Sent {formatDateTime(pending.sentAt)}</span>
                  {pending.expired && (
                    <span className="pending-invites-date">Link expired. Send a new invitation to this email.</span>
                  )}
                  <button
                    type="button"
                    className="pending-invites-cancel"
                    onClick={() => setInvitationToCancel(pending)}
                    data-testid="pending-invite-cancel"
                    aria-label={`Cancel the invitation for ${pending.email}`}
                  >
                    Cancel invitation
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
