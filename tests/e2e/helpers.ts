// Small helpers for the browser tests. They only use the data-testid names listed by the front end.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, '..', '..', 'shared', 'fixtures');
export const fixture = (name: string) => JSON.parse(fs.readFileSync(path.join(fixtures, `${name}.json`), 'utf8'));

export const PASSWORD = 'Passw0rd!';
export const RPC_URL = process.env.E2E_RPC_URL ?? 'http://127.0.0.1:8545';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000/api';

// Hardhat accounts used by the seeded team: alice #1, bob #2, carol #3, dave #4. The PM is #0.
export const ACCOUNT_INDEX: Record<string, number> = { pm: 0, alice: 1, bob: 2, carol: 3, dave: 4 };

// A new browser window with its own cookies and local storage, so two people can be logged in at once.
export async function newUser(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { context, page };
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await page.waitForURL(/\/dashboard/);
}

// Choose a Dev wallet account (Hardhat account index) and connect it.
export async function connectDevWallet(page: Page, index: number) {
  await page.getByTestId('dev-account-select').selectOption(String(index));
  await page.getByTestId('wallet-connect-dev').click();
  await expect(page.getByTestId('wallet-address')).toBeVisible();
}

// Wait for the transaction box to say Confirmed.
export async function expectTxConfirmed(page: Page) {
  await expect(page.getByTestId('tx-phase')).toHaveText('Confirmed', { timeout: 60_000 });
}

// Open the demo project from the dashboard and return its id.
export async function openDemoProject(page: Page): Promise<string> {
  await page.goto('/dashboard');
  await page.getByTestId('project-link').filter({ hasText: 'E-Commerce Application' }).first().click();
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}/);
  return page.url().match(/\/projects\/([0-9a-f-]{36})/)![1];
}

// Ask the chain directly (no browser, no API) for a value, so the page can be checked against the real record.
export async function rpc(method: string, params: unknown[] = []) {
  const res = await fetch(RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body: any = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}
