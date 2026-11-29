// Settings for the browser full system tests. You normally never need to touch this file.
// Start the tests with "npm run test:browser" (not with "npx playwright test"), because the runner prepares the blockchain first.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));

// The ports of the tests. They are all different from the demo.
const API_PORT = 4200;
const WEB_PORT = 3200;

export default defineConfig({
  testDir: './browser',
  // One test at a time, because they share one blockchain and one database.
  workers: 1,
  // A whole journey through the real system takes a few minutes.
  timeout: 300000,
  expect: { timeout: 60000 },
  reporter: [['list']],

  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // The tests run in the real Google Chrome that is installed on this computer.
    channel: 'chrome',
    // Chrome runs without a visible window by default. To WATCH the test, start it with:  set HEADED=1  (PowerShell: $env:HEADED=1)
    headless: !process.env.HEADED,
    viewport: { width: 1366, height: 900 },
    // Also keep a screenshot when a test fails, so there is something to look at.
    screenshot: 'only-on-failure',
  },

  // Playwright starts the REAL back end and the REAL front end (not the mock mode) before the tests, and stops them after.
  webServer: [
    {
      command: 'npx tsx src/server.ts',
      cwd: path.resolve(thisFolder, '../../backend'),
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 120000,
      reuseExistingServer: false,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        JWT_SECRET: 'secret-used-only-in-the-tests',
        FRONTEND_URL: `http://localhost:${WEB_PORT}`,
        RPC_URL: process.env.TEST_RPC_URL,
        CHAIN_ID: '31337',
        CONTRACT_ADDRESS: process.env.TEST_CONTRACT_ADDRESS,
        PROJECT_MANAGER_ADDRESS: process.env.TEST_PROJECT_MANAGER_ADDRESS,
        // The Dev wallet lets each person pick a test account in the browser, so no wallet extension is needed.
        DEV_WALLET: 'true',
        // No email settings, so no real email is ever sent. The codes are read from the dev mailbox.
        SMTP_HOST: '',
        SMTP_USER: '',
        SMTP_PASS: '',
      },
    },
    {
      command: `npx next dev -p ${WEB_PORT}`,
      cwd: path.resolve(thisFolder, '../../frontend'),
      url: `http://localhost:${WEB_PORT}/login`,
      timeout: 180000,
      reuseExistingServer: false,
      env: {
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}/api`,
        // A separate build folder, so we do not mix with the normal one.
        NEXT_DIST_DIR: '.next-e2e',
      },
    },
  ],
});
