import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Use PLAYWRIGHT_BROWSERS_PATH when provided, otherwise fall back to Playwright's default browser.
function findChromium(): string | undefined {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !fs.existsSync(root)) return undefined;
  const folder = fs.readdirSync(root).filter((f) => /^chromium-\d+$/.test(f)).sort().pop();
  const exe = folder ? path.join(root, folder, 'chrome-linux', 'chrome') : '';
  return exe && fs.existsSync(exe) ? exe : undefined;
}

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  timeout: 300_000,            // one long flow with several transactions
  expect: { timeout: 30_000 },
  workers: 1,                  // the tests share one chain and one database
  fullyParallel: false,
  retries: 0,
  outputDir: '../.run/playwright-output',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { executablePath: findChromium(), args: ['--no-sandbox'] },
  },
  projects: [{ name: 'chromium', use: { viewport: { width: 1280, height: 900 } } }],
});
