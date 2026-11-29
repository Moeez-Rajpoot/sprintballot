// Settings read from environment variables (see .env.example).
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));

// The deploy script writes the contract address into this file.
const DEPLOYMENT_FILE = path.resolve(thisFolder, '../../contracts/deployments/localhost.json');

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function isTest(): boolean {
  return process.env.NODE_ENV === 'test';
}

export function databaseUrl(): string {
  return process.env.DATABASE_URL || 'postgres://sprintballot@localhost:5433/sprintballot';
}

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) {
    return secret;
  }
  if (isProduction()) {
    throw new Error('JWT_SECRET must be set in production');
  }
  // Development and tests only. Never used in production.
  return 'dev-only-secret-not-for-production';
}

export function port(): number {
  return Number(process.env.PORT || 4000);
}

// The address of the web site, without a trailing slash.
export function frontendUrl(): string {
  const url = process.env.FRONTEND_URL || 'http://localhost:3000';
  return url.replace(/\/$/, '');
}

export function rpcUrl(): string {
  return process.env.RPC_URL || 'http://127.0.0.1:8545';
}

export function devWalletEnabled(): boolean {
  return process.env.DEV_WALLET === 'true';
}

// How much work bcrypt does for each password. Lower in tests so they run fast.
export function bcryptCost(): number {
  if (isTest()) {
    return 4;
  }
  return 12;
}

// ---- Sending real emails (invitations) ----
// Email is switched on by setting SMTP_HOST, SMTP_USER and SMTP_PASS (see .env.example).
// If they are not set, no email is sent and the Project Manager copies the invitation link from the page instead.

export interface MailSettings {
  host: string;
  port: number;
  secure: boolean; // true for port 465 (the connection is encrypted from the start)
  user: string;
  password: string;
  from: string; // the "From" of the email, for example: SprintBallot <you@gmail.com>
}

// The email settings, or null when email is not set up.
export function mailSettings(): MailSettings | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASS;
  if (!host || !user || !password) {
    return null;
  }

  const port = Number(process.env.SMTP_PORT || 465);

  // Port 465 is encrypted from the start. Other ports (587) start plain and then switch to encrypted (STARTTLS).
  let secure = port === 465;
  if (process.env.SMTP_SECURE === 'true') {
    secure = true;
  }
  if (process.env.SMTP_SECURE === 'false') {
    secure = false;
  }

  const from = process.env.MAIL_FROM || `SprintBallot <${user}>`;
  return { host, port, secure, user, password, from };
}

interface Deployment {
  address?: string;
  chainId?: number;
  projectManager?: string;
}

// The deployment file is read each time, so deploying after the API has started still works.
function readDeployment(): Deployment {
  try {
    if (existsSync(DEPLOYMENT_FILE)) {
      return JSON.parse(readFileSync(DEPLOYMENT_FILE, 'utf8'));
    }
  } catch {
    // A broken file is treated like a missing one.
  }
  return {};
}

// The address of the smart contract, or null when none is deployed yet.
export function contractAddress(): string | null {
  const fromEnvironment = process.env.CONTRACT_ADDRESS;
  if (fromEnvironment) {
    return fromEnvironment;
  }
  return readDeployment().address || null;
}

// The wallet that is the Project Manager of the smart contract (written by the deploy script), or null when unknown.
export function projectManagerAddress(): string | null {
  const fromEnvironment = process.env.PROJECT_MANAGER_ADDRESS;
  if (fromEnvironment) {
    return fromEnvironment;
  }
  return readDeployment().projectManager || null;
}

export function chainId(): number {
  const fromEnvironment = process.env.CHAIN_ID;
  if (fromEnvironment) {
    return Number(fromEnvironment);
  }
  return Number(readDeployment().chainId || 31337);
}
