// Sign up, log in, the "who am I" view and wallet linking.
import { getAddress, verifyMessage } from 'ethers';
import { z } from 'zod';
import { isProduction, projectManagerAddress } from '../config';
import { badRequest, conflict, forbidden, HttpError, unauthorized } from '../errors';
import { emailIsConfigured, sendVerificationEmail, verificationMessage } from '../lib/mailer';
import { checkPassword, hashPassword } from '../lib/passwords';
import { hashVerificationCode, newNonce, newVerificationCode, signLoginToken } from '../lib/tokens';
import { email, parse, password, text } from '../lib/validate';
import { writeMailbox } from '../repos/invitations';
import { listProjectsForUser } from '../repos/projects';
import * as users from '../repos/users';
import { isUniqueViolation } from './access';

// What a sign up request must look like.
export const signupSchema = z.object({ name: text(100), email, password });

// What a login request must look like. The password is only checked for a sensible length here.
export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

// What a "link my wallet" request must look like.
const walletSchema = z.object({
  address: z.string().trim().regex(/^0x[0-9a-fA-F]{40}$/, 'must be an Ethereum address'),
  signature: z.string().trim().regex(/^0x[0-9a-fA-F]+$/, 'must be a hex signature').max(400),
});

// The parts of a user that are safe to send to the web site (never the password hash).
export function publicUser(user: users.UserRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    walletAddress: user.wallet_address,
    canCreateProjects: user.can_create_projects,
  };
}

// A throw-away hash. When somebody logs in with an unknown email we still check a password against it,
// so an unknown email takes as long as a wrong password and nobody can find out which emails exist.
let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (dummyHashPromise === null) {
    dummyHashPromise = hashPassword('not-a-real-password');
  }
  return dummyHashPromise;
}

// What the confirm-email and resend requests must look like.
const verifySchema = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'must be the 6-digit code') });
const resendSchema = z.object({ email });

const CODE_VALID_MINUTES = 15;
const MAX_WRONG_CODES = 5;
const RESEND_AFTER_SECONDS = 30;

// Makes a new 6-digit code for the account and emails it.
// No email set up: in development the message goes to the dev mailbox instead; in production this is an error.
async function sendVerificationCode(user: users.UserRow): Promise<void> {
  const code = newVerificationCode();
  await users.saveVerificationCode(user.id, hashVerificationCode(user.id, code));

  if (emailIsConfigured()) {
    try {
      await sendVerificationEmail(user.email, user.name, code, CODE_VALID_MINUTES);
      console.log(`[mail] Confirmation code sent to ${user.email}`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.error(`[mail] Could not send the confirmation code to ${user.email}: ${reason}`);
      throw new HttpError(502, 'EMAIL_NOT_SENT', 'We could not send the confirmation email. Check the address and try again.');
    }
    return;
  }

  if (isProduction()) {
    throw new HttpError(503, 'EMAIL_NOT_SET_UP', 'Email is not set up on the server, so no confirmation code can be sent.');
  }

  const message = verificationMessage(user.name, code, CODE_VALID_MINUTES);
  await writeMailbox({ to: user.email, subject: message.subject, body: message.text });
  console.log(`[mail] Confirmation code for ${user.email} written to the dev mailbox (GET /api/dev/mailbox)`);
}

// Creates a new account (a manager account) that is not active yet. A 6-digit code is emailed to the person;
// the account can be used after the code is entered (see verifyEmail).
export async function signup(body: unknown) {
  const data = parse(signupSchema, body);

  const existingUser = await users.findUserByEmail(data.email);

  // An account that never confirmed its email does not block the address: the person can sign up again and get a new code.
  if (existingUser && !existingUser.email_verified) {
    const passwordHash = await hashPassword(data.password);
    await users.resetUnverifiedAccount(existingUser.id, data.name, passwordHash);
    await sendVerificationCode({ ...existingUser, name: data.name });
    return { verificationRequired: true, email: existingUser.email };
  }
  if (existingUser) {
    throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
  }

  try {
    const passwordHash = await hashPassword(data.password);
    const user = await users.createUser({ name: data.name, email: data.email, passwordHash: passwordHash, emailVerified: false });
    await sendVerificationCode(user);
    return { verificationRequired: true, email: user.email };
  } catch (err) {
    // Two sign ups with the same email at the same moment: the database refuses the second one.
    if (isUniqueViolation(err)) {
      throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
    }
    throw err;
  }
}

// Checks email and password and returns a login token.
export async function login(body: unknown) {
  const data = parse(loginSchema, body);

  const user = await users.findUserByEmail(data.email);

  // Always check a password, even for an unknown email (see getDummyHash).
  let hashToCheck: string;
  if (user) {
    hashToCheck = user.password_hash;
  } else {
    hashToCheck = await getDummyHash();
  }
  const passwordIsCorrect = await checkPassword(data.password, hashToCheck);

  // The same message for "no such email" and "wrong password".
  if (!user || !passwordIsCorrect) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.');
  }

  // Only somebody who knows the password hears this, so it does not reveal which emails exist.
  if (!user.email_verified) {
    throw new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Your email address is not confirmed yet. Enter the code we emailed you.');
  }
  return { token: signLoginToken(user.id), user: publicUser(user) };
}

// The person types the 6-digit code from the email. If it is right the account becomes active and is logged in.
export async function verifyEmail(body: unknown) {
  const data = parse(verifySchema, body);
  const wrongCode = () => new HttpError(400, 'INVALID_CODE', 'That code is not correct or has expired. Ask for a new code.');

  const user = await users.findUserByEmail(data.email);
  if (!user) {
    throw wrongCode();
  }

  // Already confirmed (for example the person pressed the button twice): nothing more to check.
  if (user.email_verified) {
    throw conflict('ALREADY_VERIFIED', 'This email is already confirmed. Please log in.');
  }

  const codeIsUsable =
    user.verification_code_hash !== null &&
    user.verification_expires_at !== null &&
    user.verification_expires_at.getTime() > Date.now() &&
    user.verification_attempts < MAX_WRONG_CODES;
  if (!codeIsUsable) {
    throw wrongCode();
  }

  if (hashVerificationCode(user.id, data.code) !== user.verification_code_hash) {
    const wrongGuesses = await users.recordWrongCode(user.id);
    if (wrongGuesses >= MAX_WRONG_CODES) {
      throw new HttpError(400, 'INVALID_CODE', 'Too many wrong codes. Ask for a new code.');
    }
    throw wrongCode();
  }

  await users.markEmailVerified(user.id);
  return { token: signLoginToken(user.id), user: publicUser({ ...user, email_verified: true }) };
}

// "Send me a new code". The answer is always the same, so it does not reveal which emails have an account.
export async function resendVerificationCode(body: unknown) {
  const data = parse(resendSchema, body);

  const user = await users.findUserByEmail(data.email);
  if (user && !user.email_verified) {
    const lastSent = user.verification_sent_at;
    if (lastSent && Date.now() - lastSent.getTime() < RESEND_AFTER_SECONDS * 1000) {
      throw new HttpError(429, 'TOO_SOON', `Please wait ${RESEND_AFTER_SECONDS} seconds before asking for another code.`);
    }
    await sendVerificationCode(user);
  }
  return { sent: true };
}

// The logged-in user with the list of their projects.
export async function getMe(userId: string) {
  const user = await users.findUserById(userId);
  if (!user) {
    throw unauthorized();
  }
  const projects = await listProjectsForUser(userId);
  return { ...publicUser(user), projects: projects };
}

// ---- Linking a wallet ----
// The user asks for a one-time message (nonce), signs it with their wallet,
// then we verify the signature. If it matches, the wallet is linked.

// The text the user has to sign. It contains the user id and the nonce, so a signature cannot be reused.
function walletMessage(userId: string, nonce: string): string {
  return `SprintBallot wallet link\nUser: ${userId}\nNonce: ${nonce}`;
}

export async function createWalletNonce(userId: string) {
  const nonce = newNonce();
  await users.saveNonce(userId, nonce);
  return { nonce: nonce, message: walletMessage(userId, nonce) };
}

export async function linkWallet(userId: string, body: unknown) {
  const data = parse(walletSchema, body);

  // The wallet of the contract's Project Manager can only be linked by a manager account, never by a team member.
  // This is checked first, so a refused request does not use up the nonce.
  const managerWallet = projectManagerAddress();
  if (managerWallet && data.address.toLowerCase() === managerWallet.toLowerCase()) {
    const user = await users.findUserById(userId);
    if (!user) {
      throw unauthorized();
    }
    if (!user.can_create_projects) {
      throw forbidden('This wallet belongs to the Project Manager. Only the Project Manager can connect it. Use a different wallet account.');
    }
  }

  // The user must have asked for a nonce first.
  const nonce = await users.currentNonce(userId);
  if (!nonce) {
    throw badRequest('NONCE_REQUIRED', 'Ask for a new nonce first.');
  }

  // The nonce is used up here, whatever happens next, so a signature can never be replayed.
  const nonceWasFresh = await users.claimNonce(userId, nonce);
  if (!nonceWasFresh) {
    throw badRequest('NONCE_EXPIRED', 'The nonce has expired. Ask for a new one.');
  }

  // Find out which address made the signature.
  let signerAddress: string;
  try {
    signerAddress = verifyMessage(walletMessage(userId, nonce), data.signature);
  } catch {
    throw badRequest('INVALID_SIGNATURE', 'The signature is not valid.');
  }

  // It must be the address the user claims to own.
  if (signerAddress.toLowerCase() !== data.address.toLowerCase()) {
    throw badRequest('INVALID_SIGNATURE', 'The signature was not made by that address.');
  }

  // Save the address with the usual capital letters (checksum format).
  const address = getAddress(signerAddress);
  await users.setWallet(userId, address);
  return { walletAddress: address };
}
