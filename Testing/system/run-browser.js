// Runs the browser full system tests. Use it with:  npm run test:browser
//
// It builds the system first (the same way as for the API tests), then starts Playwright, which starts the real
// back end and the real front end and opens a real browser. When Playwright is done, the blockchain is stopped.
//
// The ports are all different from the demo, so the demo can keep running:
//   blockchain 8546 (demo: 8545)   back end 4200 (demo: 4000)   front end 3200 (demo: 3000)

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RPC_URL, TEST_DATABASE_URL } from './env.js';
import { startChain, wipeDatabase } from './chain-setup.js';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));
const backendFolder = path.resolve(thisFolder, '../../backend');

const chain = await startChain();
let exitCode = 1;

try {
  // The empty test database, with its tables.
  await wipeDatabase();
  const migrated = spawnSync('npx', ['tsx', 'src/migrate.ts'], {
    cwd: backendFolder,
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
  if (migrated.status !== 0) {
    throw new Error('The database tables could not be created.');
  }

  // Playwright reads these settings to start the back end and the front end.
  const result = spawnSync('npx', ['playwright', 'test', ...process.argv.slice(2)], {
    cwd: thisFolder,
    shell: true,
    stdio: 'inherit',
    env: {
      ...process.env,
      TEST_CONTRACT_ADDRESS: chain.address,
      TEST_PROJECT_MANAGER_ADDRESS: chain.projectManager,
      TEST_RPC_URL: RPC_URL,
      TEST_DATABASE_URL: TEST_DATABASE_URL,
    },
  });
  exitCode = result.status === null ? 1 : result.status;
} finally {
  chain.stop();
}

process.exit(exitCode);
