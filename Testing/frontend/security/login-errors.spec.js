// Security tests: logging in with wrong details.
// The app must refuse the login, and it must not reveal WHY. If it said "this email does not exist",
// an attacker could use the login page to find out which email addresses have an account.

import { test, expect } from '@playwright/test';
import { typeLoginAndSubmit, PM_EMAIL, DEMO_PASSWORD } from './helpers.js';

test('login gives the same error for a wrong password and an unknown email', async ({ page }) => {
  // First a real email with a wrong password. Write down the message.
  await typeLoginAndSubmit(page, PM_EMAIL, 'ThisIsWrong123');
  await expect(page.getByTestId('login-error')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  const messageForWrongPassword = await page.getByTestId('login-error').textContent();

  // Then an email that has no account. Write down the message.
  await typeLoginAndSubmit(page, 'nobody@example.com', DEMO_PASSWORD);
  const messageForUnknownEmail = await page.getByTestId('login-error').textContent();

  // Both messages are exactly the same, so nothing is given away.
  expect(messageForWrongPassword).toBe(messageForUnknownEmail);
});

test('login does not accept SQL-style text as the password', async ({ page }) => {
  // This text is a classic trick that tries to fool a database. It must simply count as a wrong password.
  await typeLoginAndSubmit(page, PM_EMAIL, "' OR '1'='1");

  await expect(page.getByTestId('login-error')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
