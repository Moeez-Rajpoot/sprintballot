// Security tests: pages that are only for logged-in people.
// Someone who is not logged in must be sent to the login page, and after "Log out"
// the private pages must not be reachable any more (not even with the browser's Back button).

import { test, expect } from '@playwright/test';
import { loginAsProjectManager } from './helpers.js';

test('a private page sends you to the login page and shows no private data', async ({ page }) => {
  // Open a private page without logging in first
  await page.goto('/dashboard');

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByTestId('project-list')).toHaveCount(0);
});

test('after log out, the Back button does not show private pages', async ({ page }) => {
  // Log in (we land on the dashboard) and then log out
  await loginAsProjectManager(page);
  await page.getByTestId('logout').click();
  await expect(page).toHaveURL(/\/login/);

  // Press the browser's Back button, like a person on a shared computer might
  await page.goBack();

  // The private list of projects is not shown, and we are sent to login again
  await expect(page.getByTestId('project-list')).toHaveCount(0);
  await expect(page).toHaveURL(/\/login/);
});

// After login, the app can send you on to the page you wanted (the "next" part of the address).
// It must never send you to a different website, otherwise an attacker could make a link
// that logs you in on our site and then throws you onto their fake site.
test('the "next" address does not send you to another website after login', async ({ page }) => {
  await page.goto('/login?next=//evil.example.com/steal');
  await page.getByTestId('login-email').fill('moeez@example.com');
  await page.getByTestId('login-password').fill('Passw0rd!');
  await page.getByTestId('login-submit').click();

  // Give the app a moment to move us somewhere
  await page.waitForTimeout(2000);

  // We are still on our own site (localhost), not on evil.example.com
  expect(new URL(page.url()).hostname).toBe('localhost');
});
