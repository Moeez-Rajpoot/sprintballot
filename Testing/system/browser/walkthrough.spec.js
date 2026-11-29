// Browser full system test: the demo walkthrough of the README, in real Google Chrome, on the real system.
//
// Everything is real: the web pages, the back end, the database, the blockchain and the smart contract.
// A real browser clicks the buttons. The Project Manager and each team member use their own browser window,
// and every vote is signed with that person's own blockchain account (the "Dev wallet" of the test accounts).
//
// After every step the test takes a screenshot of the page and saves it in the folder "screenshots/".
// The pictures are numbered in the order they were taken, so together they show the whole journey.
//
// The steps run one after the other, and each step uses what the earlier steps made.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { seedShop, PASSWORD } from './seed.js';

test.describe.configure({ mode: 'serial' });

const screenshotFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');

let shop;        // the people and the project, made by the seed
let managerPage; // the browser window of the Project Manager
let proposalUrl; // the address of the first proposal
let pictureNumber = 0;

// ---------------------------------------------------------------------------
// Small helpers, so the steps below read like what a person does
// ---------------------------------------------------------------------------

// Takes a picture of the whole page and saves it as "01-name.png", "02-name.png" and so on.
async function shot(page, name) {
  // In a picture of the whole page the top bar (which normally stays at the top while you scroll) would appear in the
  // middle of the picture. So for the picture only, we let it stay at the top. We also hide the small round
  // "N" badge that the Next.js development server shows in the corner.
  await page.addStyleTag({ content: '.site-header { position: static !important; } nextjs-portal { display: none !important; }' });
  await page.evaluate(() => window.scrollTo(0, 0));

  pictureNumber += 1;
  const fileName = `${String(pictureNumber).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(screenshotFolder, fileName), fullPage: true });
}

// Logs in on the login page and waits for the dashboard.
async function logIn(page, email) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await page.waitForURL('**/dashboard');
}

// Chooses a test account in the wallet bar at the top and connects it ("Dev wallet").
async function connectDevWallet(page, accountNumber) {
  await page.getByTestId('dev-account-select').selectOption(String(accountNumber));
  await page.getByTestId('wallet-connect-dev').click();
  await expect(page.getByTestId('wallet-address')).toBeVisible();
}

// The coloured status label of the proposal, for example "Voting open".
function status(page) {
  return page.getByTestId('proposal-status');
}

// Ticks the items of the new proposal, in this order. The order breaks ties between items with the same votes.
async function tickItemsInOrder(page, titles) {
  for (const title of titles) {
    await page.locator(`[data-testid="proposal-item-option"][data-title="${title}"]`).check();
  }
}

// A date and time in the form the date picker wants ("2030-01-31T10:30"), some days from now.
function inDays(days) {
  const date = new Date(Date.now() + days * 24 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// A team member opens a new browser window, logs in, connects their own blockchain account and votes.
// A picture is taken before and after the vote.
async function memberVotes(browser, member, accountNumber, proposalAddress, itemTitles, pictureName) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await logIn(page, member.email);
  await page.goto(proposalAddress);
  await connectDevWallet(page, accountNumber);

  for (const title of itemTitles) {
    await page.locator(`[data-testid="vote-option"][data-title="${title}"]`).check();
  }
  await shot(page, `${pictureName}-ticked-items`);
  await page.getByTestId('vote-submit').click();

  // After the vote is on the blockchain, the page says so.
  await expect(page.getByTestId('already-voted')).toBeVisible();
  await shot(page, `${pictureName}-vote-recorded`);
  await context.close();
}

// ---------------------------------------------------------------------------
// The journey
// ---------------------------------------------------------------------------

test.beforeAll(async () => {
  // Remove the pictures of an older run, so they never get mixed in with the new ones.
  // (Only the ".png" files are removed. The README that explains the pictures stays.)
  fs.mkdirSync(screenshotFolder, { recursive: true });
  for (const fileName of fs.readdirSync(screenshotFolder)) {
    if (fileName.endsWith('.png')) {
      fs.rmSync(path.join(screenshotFolder, fileName));
    }
  }

  // The people and the project are prepared through the back end. The browser tests start at the interesting part.
  shop = await seedShop();
});

test.describe('the full journey in the browser', () => {
  test('part 1: the Project Manager logs in and sees the project, the six backlog items and the team of five', async ({ browser }) => {
    await test.step('step 1: the Project Manager logs in and opens the project', async () => {
      managerPage = await (await browser.newContext()).newPage();

      await managerPage.goto('/login');
      await shot(managerPage, 'step01-login-page');
      await logIn(managerPage, shop.manager.email);
      await shot(managerPage, 'step01-dashboard-after-login');
      await managerPage.getByTestId('project-link').first().click();

      await expect(managerPage.getByTestId('overview-title')).toHaveText('E-Commerce Application');
      await shot(managerPage, 'step01-project-overview');
    });

    await test.step('step 2: the backlog shows the six items', async () => {
      await managerPage.getByTestId('tab-backlog').click();

      await expect(managerPage.getByTestId('item-row')).toHaveCount(6);
      await expect(managerPage.getByTestId('item-name').first()).toBeVisible();
      await shot(managerPage, 'step02-backlog-six-items');
    });

    await test.step('step 3: the team page shows the Project Manager and the four team members', async () => {
      await managerPage.getByTestId('tab-team').click();

      // 1 manager + 4 team members, and everybody has a linked wallet
      await expect(managerPage.getByTestId('member-row')).toHaveCount(5);
      await expect(managerPage.getByTestId('wallet-linked')).toHaveCount(5);
      const team = managerPage.getByTestId('member-row');
      await expect(team.filter({ hasText: 'Arjun' })).toHaveCount(1);
      await expect(team.filter({ hasText: 'Saeed' })).toHaveCount(1);
      await shot(managerPage, 'step03-team-five-members');
    });
  });

  test('part 2: the Project Manager creates the proposal, puts it on the blockchain and opens the voting', async ({ browser }) => {
    await test.step('step 4: the Project Manager connects wallet #0 and creates the proposal', async () => {
      await managerPage.getByTestId('tab-proposals').click();
      await connectDevWallet(managerPage, 0);
      await shot(managerPage, 'step04-wallet-connected');

      await managerPage.getByTestId('proposal-add-toggle').click();
      await managerPage.getByTestId('proposal-title').fill('Sprint 1 backlog vote');
      await tickItemsInOrder(managerPage, ['User Registration', 'Login', 'Product Search', 'Shopping Cart', 'Payment', 'Notifications']);
      await managerPage.getByTestId('proposal-max').fill('3');
      await managerPage.getByTestId('proposal-quorum').fill('4');
      await shot(managerPage, 'step04-proposal-form-filled');
      await managerPage.getByTestId('proposal-create').click();

      // The new proposal opens. It is saved, but it is not on the blockchain yet.
      await expect(managerPage.getByTestId('proposal-title-text')).toHaveText('Sprint 1 backlog vote');
      await expect(status(managerPage)).toHaveText('Draft (not on chain yet)');
      proposalUrl = managerPage.url();
      await shot(managerPage, 'step04-proposal-saved-as-draft');
    });

    await test.step('step 5: "Create on chain" puts it on the blockchain', async () => {
      await managerPage.getByTestId('pm-create-onchain').click();

      await expect(status(managerPage)).toHaveText('Created on chain');
      await shot(managerPage, 'step05-created-on-chain');
    });

    await test.step('step 6: "Open voting" opens it', async () => {
      await managerPage.getByTestId('pm-open').click();

      await expect(status(managerPage)).toHaveText('Voting open');
      await shot(managerPage, 'step06-voting-open');
    });
  });

  test('part 3: the four team members vote, closing too early is refused, then the voting is closed and the counts appear', async ({ browser }) => {
    await test.step('step 7: the four team members each vote from their own browser window', async () => {
      const [arjun, ridam, amrit, saeed] = shop.members;

      // The ticks of the README table. Each person picks 3 items.
      await memberVotes(browser, arjun, 1, proposalUrl, ['Login', 'Product Search', 'Payment'], 'step07-arjun');
      await memberVotes(browser, ridam, 2, proposalUrl, ['Login', 'Product Search', 'Shopping Cart'], 'step07-ridam');
      await memberVotes(browser, amrit, 3, proposalUrl, ['Login', 'Payment', 'Shopping Cart'], 'step07-amrit');
      await memberVotes(browser, saeed, 4, proposalUrl, ['Product Search', 'Payment', 'Notifications'], 'step07-saeed');
    });

    await test.step('step 8: the Project Manager cannot close the voting too early, and the vote counts stay hidden', async () => {
      await managerPage.getByTestId('proposal-refresh').click();
      await expect(managerPage.getByTestId('counts-hidden')).toBeVisible();
      await shot(managerPage, 'step08-four-ballots-counts-hidden');

      await managerPage.getByTestId('pm-close').click();

      // The blockchain refuses, and the page explains why in plain words.
      await expect(managerPage.getByTestId('tx-error').first()).toContainText('Voting is still open');
      await expect(status(managerPage)).toHaveText('Voting open');
      await shot(managerPage, 'step08-close-too-early-refused');
    });

    await test.step('step 9: after the clock is moved forward, the voting is closed and the counts appear', async () => {
      // The "Dev: jump to just after the end time" button moves the clock of the test blockchain.
      await managerPage.getByTestId('devtools-ffwd-to-end').click();
      await managerPage.getByTestId('pm-close').click();

      await expect(status(managerPage)).toHaveText('Voting closed');
      // Registration 0, Login 3, Search 3, Cart 2, Payment 3, Notifications 1
      const votesOf = (title) => managerPage.locator(`[data-testid="count-row"][data-title="${title}"] [data-testid="count-votes"]`);
      await expect(votesOf('User Registration')).toHaveText('0');
      await expect(votesOf('Login')).toHaveText('3');
      await expect(votesOf('Product Search')).toHaveText('3');
      await expect(votesOf('Shopping Cart')).toHaveText('2');
      await expect(votesOf('Payment')).toHaveText('3');
      await expect(votesOf('Notifications')).toHaveText('1');
      await shot(managerPage, 'step09-voting-closed-vote-counts');
    });
  });

  test('part 4: the result is finalised into a sprint plan, and the history shows it', async ({ browser }) => {
    await test.step('step 10: "Finalise result" builds the sprint plan', async () => {
      await managerPage.getByTestId('pm-finalise').click();

      await expect(status(managerPage)).toHaveText('Finalised');
      // The build order: Registration first (Login needs it), then Login, Product Search, Notifications.
      const planned = managerPage.getByTestId('sprint-item');
      await expect(planned).toHaveCount(4);
      await expect(planned.nth(0)).toHaveAttribute('data-title', 'User Registration');
      await expect(planned.nth(1)).toHaveAttribute('data-title', 'Login');
      await expect(planned.nth(2)).toHaveAttribute('data-title', 'Product Search');
      await expect(planned.nth(3)).toHaveAttribute('data-title', 'Notifications');
      await expect(managerPage.getByTestId('total-points')).toHaveText('16');
      await expect(managerPage.getByTestId('capacity')).toHaveText('20');
      // Registration got no votes itself. It is marked as needed by another item.
      await expect(planned.nth(0).getByTestId('sprint-reason')).toContainText('Needed by another item');
      await shot(managerPage, 'step10-finalised-sprint-plan');
    });

    await test.step('step 11: Payment and the Shopping Cart are listed as "Does not fit"', async () => {
      const skipped = managerPage.getByTestId('skipped-item');

      await expect(skipped).toHaveCount(2);
      await expect(managerPage.locator('[data-testid="skipped-item"][data-title="Payment"]')).toBeVisible();
      await expect(managerPage.locator('[data-testid="skipped-item"][data-title="Shopping Cart"]')).toBeVisible();
      await expect(skipped.first().getByTestId('skip-reason')).toContainText('Does not fit');
      await managerPage.getByTestId('skipped-list').scrollIntoViewIfNeeded();
      await shot(managerPage, 'step11-items-that-do-not-fit');
    });

    await test.step('step 12: the result is linked to the blockchain with a result hash and transaction hashes', async () => {
      await expect(managerPage.getByTestId('result-hash')).toContainText('0x');
      await expect(managerPage.getByTestId('create-tx-hash')).toContainText('0x');
      await expect(managerPage.getByTestId('final-tx-hash')).toContainText('0x');
      await managerPage.getByTestId('chain-references').scrollIntoViewIfNeeded();
      await shot(managerPage, 'step12-result-hash-and-transactions');
    });

    await test.step('step 13: the history lists the finished decision', async () => {
      await managerPage.getByTestId('tab-history').click();

      await expect(managerPage.getByTestId('history-entry')).toHaveCount(1);
      await expect(managerPage.getByTestId('history-title')).toHaveText('Sprint 1 backlog vote');
      await shot(managerPage, 'step13-history');
    });
  });
});

test.describe('the failure path in the browser: too few people vote', () => {
  test('a proposal that misses its quorum cannot be finalised, but can be marked as failed', async ({ browser }) => {
    // Setup: a second proposal for the same project. Quorum 4, but only ONE person will vote.
    // The first proposal moved the clock of the blockchain forward by about a day, so this proposal
    // must end later than that: we set its end time 10 days from now.
    await managerPage.getByTestId('tab-proposals').click();
    await managerPage.getByTestId('proposal-add-toggle').click();
    await managerPage.getByTestId('proposal-title').fill('Will not reach the quorum');
    await tickItemsInOrder(managerPage, ['Login', 'Product Search']);
    await managerPage.getByTestId('proposal-max').fill('2');
    await managerPage.getByTestId('proposal-quorum').fill('4');
    await managerPage.getByTestId('proposal-end').fill(inDays(10));
    await shot(managerPage, 'failure01-second-proposal-form');
    await managerPage.getByTestId('proposal-create').click();
    await expect(managerPage.getByTestId('proposal-title-text')).toHaveText('Will not reach the quorum');
    const secondUrl = managerPage.url();

    // Put it on the chain, open it
    await managerPage.getByTestId('pm-create-onchain').click();
    await expect(status(managerPage)).toHaveText('Created on chain');
    await managerPage.getByTestId('pm-open').click();
    await expect(status(managerPage)).toHaveText('Voting open');
    await shot(managerPage, 'failure02-second-proposal-open');

    // Only one person votes
    await memberVotes(browser, shop.members[0], 1, secondUrl, ['Login'], 'failure03-arjun');

    // The time is over: close it
    await managerPage.getByTestId('proposal-refresh').click();
    await managerPage.getByTestId('devtools-ffwd-to-end').click();
    await managerPage.getByTestId('pm-close').click();
    await expect(status(managerPage)).toHaveText('Voting closed');
    await shot(managerPage, 'failure04-closed-only-one-ballot');

    // Do 1: finalising is refused, and the page explains why
    await managerPage.getByTestId('pm-finalise').click();
    await expect(managerPage.getByTestId('tx-error').first()).toContainText('Not enough people voted');
    await shot(managerPage, 'failure05-finalise-refused-quorum-not-met');

    // Do 2: marking as failed works
    await managerPage.getByTestId('pm-mark-failed').click();
    await expect(status(managerPage)).toHaveText('Failed (quorum not met)');
    await expect(managerPage.getByTestId('failed-notice')).toBeVisible();
    await shot(managerPage, 'failure06-marked-as-failed');

    // Check: it is not in the history. Only the first proposal is.
    await managerPage.getByTestId('tab-history').click();
    await expect(managerPage.getByTestId('history-entry')).toHaveCount(1);
    await expect(managerPage.getByTestId('history-title')).toHaveText('Sprint 1 backlog vote');
    await shot(managerPage, 'failure07-history-only-first-proposal');
  });
});
