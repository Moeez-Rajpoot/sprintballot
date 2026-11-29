// Settings for the full system tests. This file is loaded before every test file.
//
// IMPORTANT: the tests use their OWN database ("sprintballot_test") and their OWN blockchain (a Hardhat node on port 8546),
// so your demo (database "sprintballot", blockchain on port 8545) is never touched.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));

export const CHAIN_FILE = path.join(thisFolder, '.run', 'chain.json');
export const RPC_URL = 'http://127.0.0.1:8546';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgres://sprintballot:sprintballot@localhost:5433/sprintballot_test';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'secret-used-only-in-the-tests';
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.RPC_URL = RPC_URL;
process.env.CHAIN_ID = '31337';

// No email settings, so no real email is ever sent. The "emails" go to the dev mailbox table.
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';

// The address of the contract is only known after the global setup has deployed it. It is saved in a small file.
if (fs.existsSync(CHAIN_FILE)) {
  const chain = JSON.parse(fs.readFileSync(CHAIN_FILE, 'utf8'));
  process.env.CONTRACT_ADDRESS = chain.address;
  process.env.PROJECT_MANAGER_ADDRESS = chain.projectManager;
}
