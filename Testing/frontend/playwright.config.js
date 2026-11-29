// Settings for the security tests (Playwright opens a real Chrome-like browser and clicks through the app).
// You normally never need to touch this file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));

// We use port 3100, so the tests never clash with the demo that runs on port 3000.
const PORT = 3100;

export default defineConfig({
  testDir: './security',
  // One test at a time. They all share the same small app, so this keeps things simple and predictable.
  workers: 1,
  // A test that takes longer than 30 seconds has most likely got stuck.
  timeout: 30000,
  reporter: [['list']],

  use: {
    baseURL: `http://localhost:${PORT}`,
    // Keep a screenshot only when a test fails, so there is something to look at.
    screenshot: 'only-on-failure',
  },

  // Before the tests start, Playwright starts the front end by itself in "mock mode"
  // (the app runs alone in the browser, with a fake back end and a fake blockchain),
  // and stops it again when the tests are finished.
  webServer: {
    command: `npx next dev -p ${PORT}`,
    cwd: path.resolve(thisFolder, '../../frontend'),
    url: `http://localhost:${PORT}/login`,
    timeout: 120000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_MOCK: 'true',
      // A separate build folder, so we do not mix with the normal one.
      NEXT_DIST_DIR: '.next-mock',
    },
  },
});
