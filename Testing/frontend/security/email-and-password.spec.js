// Security tests: what happens when someone types a bad email or a bad password on the sign-up page?
// A good app refuses bad input and stays on the page. A bad app lets it through.
// "Staying on the page" means the web address is still /signup and we did not move on to /verify-email.

import { test, expect } from '@playwright/test';
import { typeSignupAndSubmit } from './helpers.js';

test('sign-up refuses bad emails, including "abc@gmail"', async ({ page }) => {
  // These are things people type by mistake (or on purpose) instead of a real email address.
  const badEmails = ['abc', '@gmail.com', 'abc@gmail', 'abc @gmail.com'];

  for (const badEmail of badEmails) {
    // Try to sign up with this bad email and a good password
    await typeSignupAndSubmit(page, { name: 'Test Person', email: badEmail, password: 'GoodPassw0rd!' });

    // Wait a moment, because a bad sign-up that was wrongly accepted would move on after a short delay
    await page.waitForTimeout(1500);

    // Check: we are still on the sign-up page
    await expect(page, `"${badEmail}" should be refused`).toHaveURL(/\/signup/);
  }
});

test('sign-up refuses a password that is too short', async ({ page }) => {
  // A good email, but a password with only 5 characters
  await typeSignupAndSubmit(page, { name: 'Test Person', email: 'short.password@example.com', password: 'abc12' });
  await page.waitForTimeout(1500);

  await expect(page).toHaveURL(/\/signup/);
});

test('sign-up works with a good email and password (the control test)', async ({ page }) => {
  // If this one fails, the tests above prove nothing, because sign-up would be broken for everybody.
  const uniqueEmail = `good.${Date.now()}@example.com`;

  await typeSignupAndSubmit(page, { name: 'Good Person', email: uniqueEmail, password: 'GoodPassw0rd!' });

  await expect(page).toHaveURL(/\/verify-email/);
});
