// Security tests: script injection (also called XSS).
// An attacker types a small piece of program code into a text box, for example as a project name.
// If the app is careless, it would RUN that code when it shows the name to other people.
// A safe app shows it as plain, harmless text.
//
// How we check: our "attack" text tries to set window.hackWorked to true. If the app ran it, we would see that.

import { test, expect } from '@playwright/test';
import { loginAsProjectManager } from './helpers.js';

test('a script in a project name is shown as plain text and does not run', async ({ page }) => {
  const attack = '<script>window.hackWorked = true</script>';

  // Log in and create a project whose name is the attack
  await loginAsProjectManager(page);
  await page.getByTestId('new-project').click();
  await page.getByTestId('project-name').fill(attack);
  await page.getByTestId('project-create').click();

  // Go back to the list of projects, where the name is shown
  await page.goto('/dashboard');
  await expect(page.getByTestId('project-card').first()).toBeVisible();

  // The attack text is visible as normal text, and it did NOT run
  await expect(page.getByTestId('project-list')).toContainText(attack);
  expect(await page.evaluate(() => window.hackWorked)).toBeUndefined();
});

test('a broken image with code in a backlog item title does not run', async ({ page }) => {
  const attack = '<img src="x" onerror="window.hackWorked = true">';

  // Log in, open the backlog of the first project and add an item whose title is the attack
  await loginAsProjectManager(page);
  await page.getByTestId('project-link').first().click();
  await page.getByRole('link', { name: /backlog/i }).first().click();
  await page.getByTestId('item-add-toggle').click();
  await page.getByTestId('item-title').fill(attack);
  await page.getByTestId('item-points').fill('3');
  await page.getByTestId('item-save').click();

  // The title is shown as normal text, and it did NOT run
  await expect(page.getByTestId('item-list')).toContainText(attack);
  expect(await page.evaluate(() => window.hackWorked)).toBeUndefined();
});
