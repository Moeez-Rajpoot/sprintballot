// Sign up, log in, the "who am I" view and wallet linking.
import { getAddress, verifyMessage } from 'ethers';
import { z } from 'zod';
import { badRequest, conflict, HttpError, unauthorized } from '../errors';
import { checkPassword, hashPassword } from '../lib/passwords';
import { newNonce, signLoginToken } from '../lib/tokens';
import { email, parse, password, text } from '../lib/validate';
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

// Creates a new account (a manager account) and logs it in.
export async function signup(body: unknown) {
  const data = parse(signupSchema, body);

  const existingUser = await users.findUserByEmail(data.email);
  if (existingUser) {
    throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
  }

  try {
    const passwordHash = await hashPassword(data.password);
    const user = await users.createUser({ name: data.name, email: data.email, passwordHash: passwordHash });
    return { token: signLoginToken(user.id), user: publicUser(user) };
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
  return { token: signLoginToken(user.id), user: publicUser(user) };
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
