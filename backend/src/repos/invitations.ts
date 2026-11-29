// Database access for invitations and the development mailbox.
import { Db, query } from '../db';

// An invitation together with the name of its project.
export interface InvitationRow {
  id: string;
  project_id: string;
  project_name: string;
  name: string;
  email: string;
  expires_at: Date;
  used_at: Date | null; // null while the invitation can still be used
}

// Saves a new invitation. Only the hash of the secret token is stored.
export async function createInvitation(
  data: { projectId: string; name: string; email: string; tokenHash: string; invitedBy: string; expiresAt: Date },
  db?: Db,
): Promise<{ id: string; expiresAt: Date }> {
  // A newer invitation replaces any older unused one for the same person and project.
  await query(
    `UPDATE invitations SET used_at = now()
     WHERE project_id = $1 AND lower(email) = lower($2) AND used_at IS NULL`,
    [data.projectId, data.email],
    db,
  );

  const rows = await query(
    `INSERT INTO invitations (project_id, name, email, token_hash, invited_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, expires_at`,
    [data.projectId, data.name, data.email, data.tokenHash, data.invitedBy, data.expiresAt],
    db,
  );
  return { id: rows[0].id, expiresAt: rows[0].expires_at };
}

// Finds an invitation by the hash of its token. Returns null if there is none.
// When `lock` is true the row stays locked until the transaction ends, so two people
// cannot use the same link at the same moment.
export async function findByTokenHash(tokenHash: string, db?: Db, lock = false): Promise<InvitationRow | null> {
  let lockClause = '';
  if (lock) {
    lockClause = 'FOR UPDATE OF i';
  }

  const rows = await query<InvitationRow>(
    `SELECT i.id, i.project_id, p.name AS project_name, i.name, i.email, i.expires_at, i.used_at
     FROM invitations i JOIN projects p ON p.id = i.project_id
     WHERE i.token_hash = $1 ${lockClause}`,
    [tokenHash],
    db,
  );
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

// The invitations of a project that nobody has accepted yet, newest first.
// An invitation that was replaced by a newer one for the same person is marked as used, so it is not listed.
export async function listPendingForProject(projectId: string, db?: Db) {
  const rows = await query(
    `SELECT id, name, email, created_at, expires_at FROM invitations
     WHERE project_id = $1 AND used_at IS NULL
     ORDER BY created_at DESC, id`,
    [projectId],
    db,
  );
  return rows;
}

// Deletes an invitation that nobody has accepted yet, so its link stops working.
// The invitation must belong to the project. Returns false when there is no such pending invitation.
export async function deletePending(projectId: string, invitationId: string, db?: Db): Promise<boolean> {
  const rows = await query(
    'DELETE FROM invitations WHERE id = $1 AND project_id = $2 AND used_at IS NULL RETURNING id',
    [invitationId, projectId],
    db,
  );
  return rows.length === 1;
}

// Marks the invitation as used, so the link stops working.
export async function markUsed(id: string, db?: Db): Promise<void> {
  await query('UPDATE invitations SET used_at = now() WHERE id = $1', [id], db);
}

// ---- Development mailbox: a stand-in for sending real emails ----

export async function writeMailbox(data: { to: string; subject: string; body: string }): Promise<void> {
  await query('INSERT INTO dev_mailbox (to_email, subject, body) VALUES ($1, $2, $3)', [data.to, data.subject, data.body]);
}

// The newest 100 messages, or only the ones sent to `email` when it is given.
export async function listMailbox(email?: string) {
  let emailFilter: string | null = null;
  if (email !== undefined) {
    emailFilter = email;
  }

  const rows = await query(
    `SELECT id, to_email, subject, body, created_at FROM dev_mailbox
     WHERE ($1::text IS NULL OR lower(to_email) = lower($1))
     ORDER BY created_at DESC, id LIMIT 100`,
    [emailFilter],
  );

  return rows.map((row) => ({
    id: row.id,
    to: row.to_email,
    subject: row.subject,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  }));
}
