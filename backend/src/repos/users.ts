// Database access for user accounts and wallet links.
import { Db, query } from '../db';

// One row of the "users" table.
export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  wallet_address: string | null;
  can_create_projects: boolean;
  created_at: Date;
}

// Creates an account.
// canCreateProjects is true for a manager (public sign up) and false for a team member
// (joined by invitation, or the demo team). If it is not given, the account is a manager.
export async function createUser(
  data: { name: string; email: string; passwordHash: string; canCreateProjects?: boolean },
  db?: Db,
): Promise<UserRow> {
  let canCreateProjects = true;
  if (data.canCreateProjects !== undefined) {
    canCreateProjects = data.canCreateProjects;
  }

  const rows = await query<UserRow>(
    'INSERT INTO users (name, email, password_hash, can_create_projects) VALUES ($1, $2, $3, $4) RETURNING *',
    [data.name, data.email, data.passwordHash, canCreateProjects],
    db,
  );
  return rows[0];
}

export async function setCanCreateProjects(userId: string, value: boolean): Promise<void> {
  await query('UPDATE users SET can_create_projects = $2 WHERE id = $1', [userId, value]);
}

// Finds an account by email (capital letters do not matter). Returns null if there is none.
export async function findUserByEmail(email: string, db?: Db): Promise<UserRow | null> {
  const rows = await query<UserRow>('SELECT * FROM users WHERE lower(email) = lower($1)', [email], db);
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

// Finds an account by id. Returns null if there is none.
export async function findUserById(id: string, db?: Db): Promise<UserRow | null> {
  const rows = await query<UserRow>('SELECT * FROM users WHERE id = $1', [id], db);
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

// ---- Linking a wallet: the one-time number ("nonce") ----

// Saves a new nonce for the user, with the time it was made.
export async function saveNonce(userId: string, nonce: string): Promise<void> {
  await query('UPDATE users SET wallet_nonce = $2, wallet_nonce_at = now() WHERE id = $1', [userId, nonce]);
}

// Uses up the nonce. It is removed in the same step, so it can be used only once.
// Returns true when the nonce matched and was still fresh (younger than 10 minutes).
export async function claimNonce(userId: string, nonce: string): Promise<boolean> {
  const rows = await query(
    `UPDATE users SET wallet_nonce = NULL
     WHERE id = $1 AND wallet_nonce = $2 AND wallet_nonce_at > now() - interval '10 minutes'
     RETURNING id`,
    [userId, nonce],
  );
  return rows.length === 1;
}

// The nonce the user was given last, or null if there is none.
export async function currentNonce(userId: string): Promise<string | null> {
  const rows = await query<{ wallet_nonce: string | null }>('SELECT wallet_nonce FROM users WHERE id = $1', [userId]);
  if (rows.length === 0) {
    return null;
  }
  return rows[0].wallet_nonce;
}

// ---- Small updates ----

export async function setName(userId: string, name: string): Promise<void> {
  await query('UPDATE users SET name = $2 WHERE id = $1', [userId, name]);
}

export async function setEmail(userId: string, email: string): Promise<void> {
  await query('UPDATE users SET email = $2 WHERE id = $1', [userId, email]);
}

// Several accounts may use the same wallet (see migration 003).
export async function setWallet(userId: string, address: string): Promise<void> {
  await query('UPDATE users SET wallet_address = $2 WHERE id = $1', [userId, address]);
}
