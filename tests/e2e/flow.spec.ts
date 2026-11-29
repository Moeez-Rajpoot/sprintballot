// End-to-end tests in a real browser (Chromium), against the running system:
//   front end (3000) + back end (4000) + Postgres + Hardhat node (8545) + deployed contract.
// Start the system first with scripts/dev-up.sh. People sign with the Dev wallet (Hardhat test keys).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Contract, JsonRpcProvider } from 'ethers';
import { ACCOUNT_INDEX, API_URL, RPC_URL, connectDevWallet, expectTxConfirmed, fixture, login, newUser, openDemoProject } from './helpers';

// The ballot fixture names its members alice..dave. The demo accounts use the team's names as logins.
const LOGIN_OF: Record<string, string> = { alice: 'arjun@example.com', bob: 'ridam@example.com', carol: 'amrit@example.com', dave: 'saeed@example.com' };

// Only the one read function the test needs (the full ABI is in shared/governanceAbi.ts).
const RESULT_ABI = ['function getResult(uint256 id) view returns (uint32[] counts, uint32 ballots, bytes32 resultHash)'];

const ecommerce = fixture('ecommerce');
const ballots = fixture('ecommerce_ballots');
const titleOf = (key: string) => ecommerce.items.find((i: any) => i.id === key).title as string;

// Shared by the serial tests below.
const shared: { projectId: string; proposalId: string; title: string; onchainId: string } = { projectId: '', proposalId: '', title: '', onchainId: '' };

test.describe.configure({ mode: 'serial' });

test.describe('End-to-end: the whole governance flow', () => {
  test('E-01 PM creates a proposal, members vote, voting closes, result is finalised and shown in the history', async ({ browser }) => {
    shared.title = `E2E sprint priorities ${Date.now()}`;
    const pm = await newUser(browser);

    await test.step('PM logs in with the seeded account', async () => {
      await login(pm.page, 'moeez@example.com');
      await expect(pm.page.getByTestId('user-name')).toBeVisible();
    });

    await test.step('PM opens the demo project and connects the Dev wallet (account #0)', async () => {
      shared.projectId = await openDemoProject(pm.page);
      await pm.page.getByTestId('tab-proposals').click();
      await connectDevWallet(pm.page, ACCOUNT_INDEX.pm);
    });

    await test.step('PM fills in the proposal form: six candidates in the agreed order, 3 choices each, quorum 4', async () => {
      await pm.page.getByTestId('proposal-add-toggle').click();
      await pm.page.getByTestId('proposal-title').fill(shared.title);
      for (const key of ballots.candidateOrder) {
        await pm.page.locator(`[data-testid="proposal-item-option"][data-title="${titleOf(key)}"]`).check();
      }
      await expect(pm.page.getByTestId('proposal-order-row')).toHaveCount(6);
      await pm.page.getByTestId('proposal-max').fill(String(ballots.maxSelections));
      await pm.page.getByTestId('proposal-quorum').fill(String(ballots.quorum));
      await expect(pm.page.getByTestId('proposal-start')).not.toHaveValue(''); // default times come from the chain clock
      await pm.page.getByTestId('proposal-create').click();
      await pm.page.waitForURL(/\/proposals\/[0-9a-f-]{36}/);
      shared.proposalId = pm.page.url().match(/\/proposals\/([0-9a-f-]{36})/)![1];
      await expect(pm.page.getByTestId('proposal-title-text')).toHaveText(shared.title);
    });

    await test.step('the proposal is saved but not on the chain yet; PM creates it on chain', async () => {
      await pm.page.getByTestId('pm-create-onchain').click();
      await expectTxConfirmed(pm.page);
      await expect(pm.page.getByTestId('tx-hash')).toHaveText(/^0x[0-9a-f]{64}$/);
      await expect(pm.page.getByTestId('pm-open')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('PM opens voting', async () => {
      await pm.page.getByTestId('pm-open').click();
      await expectTxConfirmed(pm.page);
      await expect(pm.page.getByTestId('pm-close')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('four team members vote with their own wallets (alice, bob, carol, dave)', async () => {
      for (const [name, picks] of Object.entries<string[]>(ballots.ballotsByMember)) {
        const member = await newUser(browser);
        await login(member.page, LOGIN_OF[name]);
        await member.page.goto(`/projects/${shared.projectId}/proposals/${shared.proposalId}`);
        await connectDevWallet(member.page, ACCOUNT_INDEX[name]);

        // Members cannot see the PM buttons.
        await expect(member.page.getByTestId('vote-form')).toBeVisible();
        await expect(member.page.getByTestId('pm-actions')).toHaveCount(0);

        for (const key of picks) await member.page.locator(`[data-testid="vote-option"][data-title="${titleOf(key)}"]`).check();
        await member.page.getByTestId('vote-submit').click();
        await expectTxConfirmed(member.page);
        await expect(member.page.getByTestId('already-voted')).toBeVisible({ timeout: 30_000 });

        // After a reload the form is gone: a second vote cannot even be started.
        await member.page.reload();
        await expect(member.page.getByTestId('already-voted')).toBeVisible();
        await expect(member.page.getByTestId('vote-form')).toHaveCount(0);
        await member.context.close();
      }
    });

    await test.step('PM sees 4 ballots but the vote counts stay hidden while voting is open', async () => {
      await pm.page.reload();
      await pm.page.getByTestId('proposal-refresh').click();
      await expect(pm.page.getByTestId('counts-hidden')).toBeVisible();
      await expect(pm.page.getByTestId('vote-counts')).toHaveCount(0);
    });

    await test.step('closing before the end time is refused with a plain message', async () => {
      await pm.page.getByTestId('pm-close').click();
      await expect(pm.page.getByTestId('tx-phase')).toHaveText('Failed', { timeout: 60_000 });
      await expect(pm.page.getByTestId('tx-error')).toContainText(/still open|end time/i);
    });

    await test.step('PM fast-forwards the chain clock past the end time (Dev tools) and closes voting', async () => {
      await pm.page.getByTestId('devtools-seconds').fill('100000');
      await pm.page.getByTestId('devtools-ffwd').click();
      await expect(pm.page.getByTestId('devtools-message')).toBeVisible();
      await pm.page.getByTestId('pm-close').click();
      await expectTxConfirmed(pm.page);
      await expect(pm.page.getByTestId('pm-finalise')).toBeVisible({ timeout: 30_000 });
      await expect(pm.page.getByTestId('quorum-info')).toContainText('4 of 4');
    });

    await test.step('after closing, the vote counts are shown and match the hand-calculated result', async () => {
      const rows = pm.page.getByTestId('count-row');
      await expect(rows).toHaveCount(6);
      for (let i = 0; i < ballots.candidateOrder.length; i++) {
        const row = pm.page.locator(`[data-testid="count-row"][data-title="${titleOf(ballots.candidateOrder[i])}"]`);
        await expect(row.getByTestId('count-votes')).toHaveText(String(ballots.expectedCountsByPosition[i]));
      }
    });

    await test.step('PM finalises; the sprint backlog appears with the expected items, order and points', async () => {
      await pm.page.getByTestId('pm-finalise').click();
      await expectTxConfirmed(pm.page);
      await expect(pm.page.getByTestId('results')).toBeVisible({ timeout: 30_000 });
      const built = pm.page.getByTestId('sprint-backlog').getByTestId('sprint-item');
      await expect(built).toHaveCount(ecommerce.expectedSprintBuildOrder.length);
      for (let i = 0; i < ecommerce.expectedSprintBuildOrder.length; i++) {
        await expect(built.nth(i)).toHaveAttribute('data-title', titleOf(ecommerce.expectedSprintBuildOrder[i]));
      }
      await expect(pm.page.getByTestId('total-points')).toHaveText(String(ecommerce.expectedTotalPoints));
      await expect(pm.page.getByTestId('capacity')).toHaveText(String(ecommerce.capacity));
      const ranking = pm.page.getByTestId('ranking-row');
      for (let i = 0; i < ecommerce.expectedRanking.length; i++) {
        await expect(ranking.nth(i)).toHaveAttribute('data-title', titleOf(ecommerce.expectedRanking[i]));
      }
      for (const key of Object.keys(ecommerce.expectedSkipped)) {
        await expect(pm.page.locator(`[data-testid="skipped-item"][data-title="${titleOf(key)}"]`)).toBeVisible();
      }
      // Registration only came in because Login needs it.
      await expect(pm.page.locator(`[data-testid="sprint-item"][data-title="${titleOf('registration')}"]`)).toContainText(/needed|required/i);
    });

    await test.step('the governance history shows the decision with its blockchain references', async () => {
      await pm.page.goto(`/projects/${shared.projectId}/history`);
      const entry = pm.page.getByTestId('history-entry').filter({ hasText: shared.title });
      await expect(entry).toHaveCount(1);
      await expect(entry.getByTestId('history-summary')).toContainText(`${ecommerce.expectedTotalPoints} of ${ecommerce.capacity} points`);
      const expectedPlan = ecommerce.expectedSprintBuildOrder.map(titleOf).join(', ');
      await expect(entry.getByTestId('history-summary')).toContainText(expectedPlan);

      const finalTx = (await entry.getByTestId('final-tx-hash').innerText()).trim();
      const createTx = (await entry.getByTestId('create-tx-hash').innerText()).trim();
      const resultHash = (await entry.getByTestId('result-hash').innerText()).trim();
      const onchainId = (await entry.getByTestId('onchain-id').innerText()).trim();
      expect(finalTx).toMatch(/^0x[0-9a-f]{64}$/);
      expect(createTx).toMatch(/^0x[0-9a-f]{64}$/);
      expect(resultHash).toMatch(/^0x[0-9a-f]{64}$/);
      shared.onchainId = onchainId;

      // The references on the page must be real: look them up on the chain without using the web app.
      const provider = new JsonRpcProvider(RPC_URL, 31337, { staticNetwork: true });
      const config = await (await fetch(`${API_URL}/config`)).json();
      const governance = new Contract(config.contractAddress, RESULT_ABI, provider);
      const chainResult = await governance.getResult(onchainId);
      expect(chainResult.resultHash).toBe(resultHash);
      expect(chainResult.counts.map(Number)).toEqual(ballots.expectedCountsByPosition);
      const finalReceipt = await provider.getTransactionReceipt(finalTx);
      expect(finalReceipt?.status).toBe(1);
      expect(finalReceipt?.to?.toLowerCase()).toBe(config.contractAddress.toLowerCase());
      const createReceipt = await provider.getTransactionReceipt(createTx);
      expect(createReceipt?.status).toBe(1);
      provider.destroy();
    });
    await pm.context.close();
  });

  test('E-02 a team member (saeed) can read the result and the history, without the Project Manager buttons', async ({ browser }) => {
    const member = await newUser(browser);
    await login(member.page, 'saeed@example.com');
    await member.page.goto(`/projects/${shared.projectId}/proposals/${shared.proposalId}`);
    await expect(member.page.getByTestId('results')).toBeVisible();
    await expect(member.page.getByTestId('total-points')).toHaveText(String(ecommerce.expectedTotalPoints));
    await expect(member.page.getByTestId('pm-actions')).toHaveCount(0);
    await member.page.goto(`/projects/${shared.projectId}/history`);
    await expect(member.page.getByTestId('history-entry').filter({ hasText: shared.title })).toHaveCount(1);
    await member.context.close();
  });

  test('E-03 a team member sees the proposal list and cannot create proposals', async ({ browser }) => {
    const bob = await newUser(browser);
    await login(bob.page, 'ridam@example.com');
    await bob.page.goto(`/projects/${shared.projectId}/proposals`);
    await expect(bob.page.getByTestId('proposal-list')).toContainText(shared.title);
    await expect(bob.page.getByTestId('proposal-form')).toHaveCount(0);
    await bob.context.close();
  });
});

test.describe('End-to-end: login and invitations', () => {
  test('E-10 a wrong password shows a plain-English error and does not log in', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('moeez@example.com');
    await page.getByLabel('Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-error')).not.toContainText(/401|unauthorized|exception|stack/i);
    await expect(page).toHaveURL(/\/login/);
  });

  test('E-11 the PM invites a member, the member chooses a password, and the PM never sees it', async ({ browser }) => {
    const pm = await newUser(browser);
    await login(pm.page, 'moeez@example.com');
    const projectId = await openDemoProject(pm.page);
    await pm.page.getByTestId('tab-team').click();
    const email = `newhire-${Date.now()}@example.com`;
    await pm.page.getByTestId('invite-name').fill('Nora Newhire');
    await pm.page.getByTestId('invite-email-input').fill(email);
    await pm.page.getByTestId('invite-send').click();
    const link = (await pm.page.getByTestId('invite-url').innerText()).trim();
    expect(link).toMatch(/accept-invite\?token=/);

    const newcomer = await newUser(browser);
    await newcomer.page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
    await expect(newcomer.page.getByTestId('invite-project')).toHaveText('E-Commerce Application');
    await expect(newcomer.page.getByTestId('invite-email')).toHaveText(email);
    await newcomer.page.getByTestId('invite-password').fill('MyOwnPassw0rd!');
    await newcomer.page.getByTestId('invite-password-repeat').fill('MyOwnPassw0rd!');
    await newcomer.page.getByTestId('invite-submit').click();
    await newcomer.page.waitForURL(/\/dashboard/);
    await expect(newcomer.page.getByTestId('project-link').filter({ hasText: 'E-Commerce Application' })).toBeVisible();

    // The link works only once.
    const again = await newUser(browser);
    await again.page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
    await expect(again.page.getByTestId('invite-invalid')).toBeVisible();

    // The PM sees the new member, without a wallet, and no password anywhere on the page.
    await pm.page.goto(`/projects/${projectId}/team`);
    const row = pm.page.getByTestId('member-row').filter({ hasText: email });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(/not linked/i);
    expect(await pm.page.content()).not.toContain('MyOwnPassw0rd!');
    for (const u of [pm, newcomer, again]) await u.context.close();
  });
});

test.describe('End-to-end: quorum failure and phone width', () => {
  test('E-20 quorum not reached: finalise is refused in plain words, then the PM marks the proposal as failed', async ({ browser }) => {
    const pm = await newUser(browser);
    await login(pm.page, 'moeez@example.com');
    const projectId = await openDemoProject(pm.page);
    await pm.page.getByTestId('tab-proposals').click();
    await connectDevWallet(pm.page, ACCOUNT_INDEX.pm);

    const title = `E2E quorum failure ${Date.now()}`;
    await pm.page.getByTestId('proposal-add-toggle').click();
    await pm.page.getByTestId('proposal-title').fill(title);
    for (const key of ['login', 'search', 'cart']) {
      await pm.page.locator(`[data-testid="proposal-item-option"][data-title="${titleOf(key)}"]`).check();
    }
    await pm.page.getByTestId('proposal-max').fill('2');
    await pm.page.getByTestId('proposal-quorum').fill('4');
    await expect(pm.page.getByTestId('proposal-start')).not.toHaveValue('');
    await pm.page.getByTestId('proposal-create').click();
    await pm.page.waitForURL(/\/proposals\/[0-9a-f-]{36}/);
    const proposalUrl = pm.page.url();

    await pm.page.getByTestId('pm-create-onchain').click();
    await expectTxConfirmed(pm.page);
    await pm.page.getByTestId('pm-open').click();
    await expectTxConfirmed(pm.page);
    await expect(pm.page.getByTestId('pm-close')).toBeVisible({ timeout: 30_000 });

    // Only alice votes: 1 ballot, quorum 4.
    const alice = await newUser(browser);
    await login(alice.page, 'arjun@example.com');
    await alice.page.goto(proposalUrl);
    await connectDevWallet(alice.page, ACCOUNT_INDEX.alice);
    await alice.page.locator(`[data-testid="vote-option"][data-title="${titleOf('login')}"]`).check();
    await alice.page.getByTestId('vote-submit').click();
    await expectTxConfirmed(alice.page);
    await alice.context.close();

    await pm.page.getByTestId('devtools-seconds').fill('100000');
    await pm.page.getByTestId('devtools-ffwd').click();
    await expect(pm.page.getByTestId('devtools-message')).toBeVisible();
    await pm.page.getByTestId('pm-close').click();
    await expectTxConfirmed(pm.page);
    await expect(pm.page.getByTestId('quorum-info')).toContainText(/not met/i);

    await pm.page.getByTestId('pm-finalise').click();
    await expect(pm.page.getByTestId('tx-phase')).toHaveText('Failed', { timeout: 60_000 });
    await expect(pm.page.getByTestId('tx-error')).toContainText(/quorum/i);

    await pm.page.getByTestId('pm-mark-failed').click();
    await expectTxConfirmed(pm.page);
    await expect(pm.page.getByTestId('failed-notice')).toBeVisible({ timeout: 30_000 });
    await expect(pm.page.getByTestId('results')).toHaveCount(0);

    // A failed proposal does not appear in the governance history.
    await pm.page.goto(`/projects/${projectId}/history`);
    await expect(pm.page.getByTestId('history-entry').filter({ hasText: title })).toHaveCount(0);
    await pm.context.close();
  });

  test('E-30 the login page and the proposal page fit a phone screen (no sideways scrolling)', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true });
    const page = await context.newPage();
    const noSidewaysScroll = async () => {
      const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
    };
    await page.goto('/login');
    await noSidewaysScroll();
    await login(page, 'arjun@example.com');
    await noSidewaysScroll();
    await page.goto(`/projects/${shared.projectId}/history`);
    await expect(page.getByTestId('history-list')).toBeVisible();
    await noSidewaysScroll();
    await context.close();
  });
});

test.describe('End-to-end: accessibility basics (WCAG 2 A and AA rules, automatic part)', () => {
  // axe-core checks labels, contrast, names of buttons, headings and more. Only serious and critical findings fail the test.
  async function scan(page: import('@playwright/test').Page, label: string) {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(result.passes.length, `${label}: axe did not check anything`).toBeGreaterThan(5);
    const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    const text = bad.map((v) => `${label}: ${v.id} (${v.impact}) on ${v.nodes.length} element(s), for example ${v.nodes[0]?.target?.join(' ')}`);
    expect(text, text.join('\n')).toEqual([]);
  }

  test('E-31 login, sign-up and the main pages have no serious accessibility problems', async ({ browser }) => {
    const anonymous = await newUser(browser);
    await anonymous.page.goto('/login');
    await scan(anonymous.page, 'login');
    await anonymous.page.goto('/signup');
    await scan(anonymous.page, 'signup');
    await anonymous.context.close();

    const pm = await newUser(browser);
    await login(pm.page, 'moeez@example.com');
    await scan(pm.page, 'dashboard');
    const projectId = await openDemoProject(pm.page);
    for (const tab of ['', '/team', '/backlog', '/sprints', '/proposals', '/history']) {
      await pm.page.goto(`/projects/${projectId}${tab}`);
      await expect(pm.page.getByTestId('loading')).toHaveCount(0, { timeout: 30_000 });
      await scan(pm.page, `project${tab || '/overview'}`);
    }
    if (shared.proposalId) {
      await pm.page.goto(`/projects/${projectId}/proposals/${shared.proposalId}`);
      await expect(pm.page.getByTestId('results')).toBeVisible();
      await scan(pm.page, 'proposal page with results');
    }
    await pm.context.close();
  });

  test('E-32 the login form can be used with the keyboard only', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').focus();
    await page.keyboard.type('moeez@example.com');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Passw0rd!');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/dashboard/);
    await expect(page.getByTestId('user-name')).toBeVisible();
  });
});
