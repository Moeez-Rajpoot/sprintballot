// Invitation tokens, one-time numbers (nonces) and login tokens (JWT).
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../config';

// A new invitation token: 32 random bytes written as 64 hex characters.
// Only the hash of this is ever stored, never the token itself.
export function newInviteToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// The SHA-256 hash of a token, as hex text.
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// True when the text looks like one of our tokens (exactly 64 hex characters).
export function isTokenShape(token: string): boolean {
  return /^[0-9a-f]{64}$/.test(token);
}

// A random number used once when linking a wallet.
export function newNonce(): string {
  return crypto.randomBytes(16).toString('hex');
}

// A random 6-digit code for confirming an email address, for example "042917".
export function newVerificationCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

// The hash that is stored instead of the code. The user id is mixed in, so the same code gives a different hash per user.
export function hashVerificationCode(userId: string, code: string): string {
  return hashToken(`${userId}:${code}`);
}

// A login token that is valid for 12 hours. The user id is stored inside it.
export function signLoginToken(userId: string): string {
  return jwt.sign({}, jwtSecret(), { subject: userId, expiresIn: '12h' });
}

// Returns the user id from a login token, or null if the token is wrong or expired.
export function readLoginToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, jwtSecret());
    if (typeof payload === 'object' && typeof payload.sub === 'string') {
      return payload.sub;
    }
    return null;
  } catch {
    return null;
  }
}
