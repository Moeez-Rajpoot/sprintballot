// Starts and stops the real back end for the API integration tests.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { BACKEND_DIR } from './paths.ts';
import { TEST_RPC_URL } from './chain.ts';

export const TEST_DATABASE_URL = process.env.SPRINTBALLOT_TEST_DATABASE_URL ?? 'postgres://sprintballot@localhost:5433/sprintballot_test';
export const API_PORT = Number(process.env.SPRINTBALLOT_TEST_API_PORT ?? 4100);

export interface BackendOptions { port: number; rpcUrl?: string; contractAddress?: string; devWallet?: boolean; nodeEnv?: string }

// Empty the test database and apply the migrations. Only ever touches a database whose name contains "test".
export async function resetDatabase(): Promise<void> {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
  try {
    const { rows } = await pool.query('SELECT current_database() AS name');
    if (!String(rows[0].name).includes('test')) throw new Error(`Refusing to reset "${rows[0].name}": not a test database`);
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  } finally {
    await pool.end();
  }
  execFileSync('npm', ['run', '--silent', 'migrate'], {
    cwd: BACKEND_DIR, stdio: 'pipe', env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, NODE_ENV: 'test' },
    shell: process.platform === 'win32', // on Windows "npm" is a .cmd file
  });
}

async function waitForHealth(url: string, child: ChildProcess, logFile: string) {
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    if (child.exitCode !== null) throw new Error(`The back end stopped at start-up. See ${logFile}`);
    try { if ((await fetch(`${url}/health`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`The back end did not answer /api/health in 60 seconds. See ${logFile}`);
}

// Start the real back end (npm start in backend/). Returns its URL and a stop function.
export async function startBackend(options: BackendOptions): Promise<{ url: string; stop: () => void }> {
  const logDir = path.resolve(BACKEND_DIR, '..', '.run');
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `test-backend-${options.port}.log`);
  const log = fs.openSync(logFile, 'w');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: options.nodeEnv ?? 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    JWT_SECRET: 'test-secret-for-the-integration-tests',
    PORT: String(options.port),
    FRONTEND_URL: 'http://localhost:3000',
    RPC_URL: options.rpcUrl ?? TEST_RPC_URL,
    DEV_WALLET: String(options.devWallet ?? true),
    CONTRACT_ADDRESS: options.contractAddress ?? '',
    // Tests must never send real emails, even when backend/.env has the Gmail settings.
    SMTP_HOST: '',
    SMTP_USER: '',
    SMTP_PASS: '',
  };
  // On Windows "npm" is a .cmd file, which can only be started through a shell.
  const useShell = process.platform === 'win32';
  const child = spawn('npm', ['start', '--silent'], { cwd: BACKEND_DIR, env, stdio: ['ignore', log, log], detached: true, shell: useShell });
  const url = `http://127.0.0.1:${options.port}/api`;
  try { await waitForHealth(url, child, logFile); } catch (e) { stopGroup(child); throw e; }
  return { url, stop: () => stopGroup(child) };
}

function stopGroup(child: ChildProcess) {
  try { if (child.pid) process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
}
