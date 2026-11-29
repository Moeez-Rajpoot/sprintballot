// Page level tests in mock mode: the real pages, the real providers, the fake API and the fake chain.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { castVote, createDraftProposal, createOpenProposal, freshMock, loginAs } from '@/test/helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), params: {} as Record<string, string>, search: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useParams: () => nav.params,
  useSearchParams: () => nav.search,
  usePathname: () => '/',
}));

import { AppShell } from '@/components/AppShell';
import { Providers } from '@/context/Providers';
import { ProjectProvider } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { getApi } from '@/lib/api';
import LoginPage from './login/page';
import ProjectOverview from './projects/[id]/page';
import ProposalPage from './projects/[id]/proposals/[pid]/page';
import type { ReactNode } from 'react';

beforeEach(async () => {
  await freshMock();
  nav.push.mockReset();
  nav.params = {};
  nav.search = new URLSearchParams();
});

// Waits for the logged-in user and the project, then shows the proposal page the way the project layout does.
function WithProject({ projectId, children }: { projectId: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading || !user) return <p>loading user</p>;
  return <ProjectProvider project={{ id: projectId, name: 'E-Commerce Application' }}>{children}</ProjectProvider>;
}

async function renderProposal(projectId: string, proposalId: string) {
  nav.params = { id: projectId, pid: proposalId };
  render(<Providers><AppShell><WithProject projectId={projectId}><ProposalPage /></WithProject></AppShell></Providers>);
  await screen.findByTestId('proposal-title-text');
}

async function renderOverview(projectId: string) {
  nav.params = { id: projectId };
  render(<Providers><AppShell><WithProject projectId={projectId}><ProjectOverview /></WithProject></AppShell></Providers>);
  await screen.findByTestId('overview-title');
}

async function connectDev(index: number) {
  await userEvent.selectOptions(await screen.findByTestId('dev-account-select'), String(index));
  await userEvent.click(screen.getByTestId('wallet-connect-dev'));
  await screen.findByTestId('wallet-address');
}

describe('project overview', () => {
  it('shows the Project Manager the checklist and their own votes, like a member', async () => {
    const { projectId } = await createOpenProposal();
    await loginAs('moeez@example.com');
    await renderOverview(projectId);
    expect(screen.getByTestId('pm-view')).toBeInTheDocument();
    expect(screen.getByTestId('pm-view')).toHaveTextContent('5 of 5 members have a linked wallet (you included)');
    expect(await screen.findByTestId('pm-votes')).toHaveTextContent('you are a voter too');
    expect(screen.getByTestId('votes-waiting')).toHaveTextContent('1 proposal waiting for your vote');
    expect(screen.queryByTestId('member-view')).not.toBeInTheDocument();
  });

  it('shows a team member only their own votes card', async () => {
    const { projectId } = await createOpenProposal();
    await loginAs('arjun@example.com');
    await renderOverview(projectId);
    expect(await screen.findByTestId('member-view')).toHaveTextContent('1 proposal waiting for your vote');
    expect(screen.queryByTestId('pm-votes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pm-view')).not.toBeInTheDocument();
  });
});

describe('login page', () => {
  it('logs in with the demo account and goes to the dashboard', async () => {
    render(<Providers><LoginPage /></Providers>);
    await userEvent.type(screen.getByTestId('login-email'), 'moeez@example.com');
    await userEvent.type(screen.getByTestId('login-password'), 'Passw0rd!');
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/dashboard'));
  });

  it('shows a plain error for a wrong password', async () => {
    render(<Providers><LoginPage /></Providers>);
    await userEvent.type(screen.getByTestId('login-email'), 'moeez@example.com');
    await userEvent.type(screen.getByTestId('login-password'), 'wrong password');
    await userEvent.click(screen.getByTestId('login-submit'));
    expect(await screen.findByTestId('login-error')).toHaveTextContent('The email or password is not correct.');
    expect(nav.push).not.toHaveBeenCalled();
  });
});

describe('wallet bar and dev tools', () => {
  it('connects a Dev wallet and fast-forwards the chain clock', async () => {
    await loginAs('arjun@example.com');
    render(<Providers><AppShell><p>page</p></AppShell></Providers>);
    expect(await screen.findByTestId('wallet-status')).toHaveTextContent('No wallet connected');
    await connectDev(1);
    expect(screen.getByTestId('wallet-address')).toHaveTextContent('0x709979');

    const before = Number(await waitFor(() => { const t = screen.getByTestId('devtools-chain-seconds').textContent; expect(t).toBeTruthy(); return t; }));
    await userEvent.clear(screen.getByTestId('devtools-seconds'));
    await userEvent.type(screen.getByTestId('devtools-seconds'), '5000');
    await userEvent.click(screen.getByTestId('devtools-ffwd'));
    await waitFor(() => expect(Number(screen.getByTestId('devtools-chain-seconds').textContent)).toBeGreaterThanOrEqual(before + 5000));
    expect(screen.getByTestId('devtools-message')).toHaveTextContent('5000 seconds');
  });

  it('links the connected wallet to the account', async () => {
    const res = await getApi().signup({ name: 'Zed', email: 'zed@example.com', password: 'longenough' });
    window.localStorage.setItem('sprintballot.token', res.token);
    render(<Providers><AppShell><p>page</p></AppShell></Providers>);
    await connectDev(7);
    await userEvent.click(await screen.findByTestId('wallet-link'));
    await waitFor(() => expect(screen.queryByTestId('wallet-link')).not.toBeInTheDocument());
    expect((await getApi().me()).walletAddress).toMatch(/^0x/);
    expect(await screen.findByTestId('wallet-link-message')).toHaveTextContent('Wallet linked to your account.');
  });

  it('lets a new account use the wallet of a demo member (Account #1 is Arjun\'s)', async () => {
    const res = await getApi().signup({ name: 'Zed', email: 'zed@example.com', password: 'longenough' });
    window.localStorage.setItem('sprintballot.token', res.token);
    render(<Providers><AppShell><p>page</p></AppShell></Providers>);
    await connectDev(1);
    await userEvent.click(await screen.findByTestId('wallet-link'));
    await waitFor(() => expect(screen.queryByTestId('wallet-link')).not.toBeInTheDocument());
    expect(await screen.findByTestId('wallet-link-message')).toHaveTextContent('Wallet linked to your account.');
    expect(screen.queryByTestId('wallet-link-error')).not.toBeInTheDocument();
    expect((await getApi().me()).walletAddress).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
  });

  it('names the Dev accounts after the demo team, like Account #0 for the Project Manager', async () => {
    await loginAs('arjun@example.com');
    render(<Providers><AppShell><p>page</p></AppShell></Providers>);
    const options = within(await screen.findByTestId('dev-account-select')).getAllByRole('option').map((o) => o.textContent ?? '');
    expect(options).toHaveLength(20);
    expect(options[0]).toContain('Account #0 (Project Manager)');
    expect(options[1]).toContain('Account #1 (Arjun)');
    expect(options[2]).toContain('Account #2 (Ridam)');
    expect(options[3]).toContain('Account #3 (Amrit)');
    expect(options[4]).toContain('Account #4 (Saeed)');
    expect(options[5]).toMatch(/^Account #5 0x/);
    expect(options[6]).toMatch(/^Account #6 0x/);
  });
});

describe('proposal page as Project Manager', () => {
  it('walks through create, open, then explains why closing too early fails', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await renderProposal(projectId, proposal.id);
    await connectDev(0);

    expect(screen.getByTestId('proposal-status')).toHaveTextContent('Draft (not on chain yet)');
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Confirmed'));
    await waitFor(() => expect(screen.getByTestId('proposal-status')).toHaveTextContent('Created on chain'));
    expect(screen.getByTestId('tx-hash').textContent).toMatch(/^0x[0-9a-f]{64}$/);

    await userEvent.click(await screen.findByTestId('pm-open'));
    await waitFor(() => expect(screen.getByTestId('proposal-status')).toHaveTextContent('Voting open'));

    await userEvent.click(await screen.findByTestId('pm-close'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Failed'));
    expect(screen.getByTestId('tx-error')).toHaveTextContent('Voting is still open.');
    expect(screen.getByTestId('counts-hidden')).toBeInTheDocument();
  });

  it('shows a failed transaction as a toast notification, not as a box inside the page', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await renderProposal(projectId, proposal.id);
    await connectDev(0);
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Confirmed'));
    await userEvent.click(await screen.findByTestId('pm-open'));
    await waitFor(() => expect(screen.getByTestId('proposal-status')).toHaveTextContent('Voting open'));
    await userEvent.click(await screen.findByTestId('pm-close'));

    const toast = await screen.findByTestId('tx-failed');
    expect(toast).toHaveAttribute('role', 'alert');
    expect(within(toast).getByTestId('tx-phase')).toHaveTextContent('Failed');
    expect(within(toast).getByText(/Close voting/)).toBeInTheDocument();
    expect(within(toast).getByTestId('tx-error')).toHaveTextContent('Voting is still open.');
    expect(screen.queryByTestId('tx-status')).not.toBeInTheDocument();

    await userEvent.click(within(toast).getByTestId('toast-close'));
    expect(screen.queryByTestId('tx-failed')).not.toBeInTheDocument();
  });

  it('clears the failure toast when the next transaction starts', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await renderProposal(projectId, proposal.id);
    await userEvent.click(screen.getByTestId('pm-create-onchain')); // no wallet yet: fails
    expect(await screen.findByTestId('tx-failed')).toBeInTheDocument();
    await connectDev(0);
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Confirmed'));
    expect(screen.queryByTestId('tx-failed')).not.toBeInTheDocument();
  });

  it('shows a plain error when the wrong wallet tries a Project Manager action', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await renderProposal(projectId, proposal.id);
    await connectDev(3);
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Failed'));
    expect(screen.getByTestId('tx-error')).toHaveTextContent('Only the Project Manager can do this.');
  });

  it('asks for a wallet first', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await renderProposal(projectId, proposal.id);
    await userEvent.click(screen.getByTestId('pm-create-onchain'));
    expect(await screen.findByTestId('tx-error')).toHaveTextContent('Connect a wallet first');
  });

  it('finalises after the end time and shows the sprint with reasons', async () => {
    const { projectId, proposal } = await createOpenProposal({ quorum: 3, max: 3 });
    for (const [i, sel] of [[1, [1, 2, 4]], [2, [1, 2, 4]], [3, [1, 2, 3]], [4, [4, 3, 5]]] as [number, number[]][]) {
      await castVote(i, proposal.onchainId, sel);
    }
    await renderProposal(projectId, proposal.id);
    await connectDev(0);
    await userEvent.click(screen.getByTestId('devtools-ffwd-to-end'));
    await userEvent.click(screen.getByTestId('pm-close'));
    await waitFor(() => expect(screen.getByTestId('proposal-status')).toHaveTextContent('Voting closed'));
    expect(screen.getByTestId('vote-counts')).toBeInTheDocument();
    await userEvent.click(await screen.findByTestId('pm-finalise'));
    const results = await screen.findByTestId('results');
    expect(within(results).getAllByTestId('sprint-item').map((e) => e.getAttribute('data-title')))
      .toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(within(results).getAllByTestId('skipped-item').map((e) => e.getAttribute('data-title'))).toEqual(['Payment', 'Shopping Cart']);
    expect(within(results).getByTestId('total-points')).toHaveTextContent('16');
  });

  it('blocks finalise when the quorum is not met and lets the PM mark it failed', async () => {
    const { projectId, proposal } = await createOpenProposal({ quorum: 3 });
    await castVote(1, proposal.onchainId, [1]);
    await renderProposal(projectId, proposal.id);
    await connectDev(0);
    await userEvent.click(screen.getByTestId('devtools-ffwd-to-end'));
    await userEvent.click(screen.getByTestId('pm-close'));
    await userEvent.click(await screen.findByTestId('pm-finalise'));
    await waitFor(() => expect(screen.getByTestId('tx-error')).toHaveTextContent('quorum not met'));
    await userEvent.click(screen.getByTestId('pm-mark-failed'));
    await waitFor(() => expect(screen.getByTestId('proposal-status')).toHaveTextContent('Failed'));
    expect(screen.getByTestId('failed-notice')).toBeInTheDocument();
  });
});

describe('proposal page as Team Member', () => {
  it('votes, sees the status steps and cannot vote again', async () => {
    const { projectId, proposal } = await createOpenProposal();
    await loginAs('arjun@example.com');
    await renderProposal(projectId, proposal.id);
    await connectDev(1);

    expect(screen.queryByTestId('pm-actions')).not.toBeInTheDocument();
    const options = screen.getAllByTestId('vote-option');
    await userEvent.click(options[1]);
    await userEvent.click(options[2]);
    await userEvent.click(screen.getByTestId('vote-submit'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Confirmed'));
    expect(await screen.findByTestId('already-voted')).toBeInTheDocument();
    expect(screen.queryByTestId('vote-form')).not.toBeInTheDocument();
    expect(screen.getByTestId('ballots')).toHaveTextContent('1 of 5 voters');
  });

  it('tells the Project Manager that they can vote too while the proposal is still a draft', async () => {
    const { projectId, proposal } = await createDraftProposal();
    await loginAs('moeez@example.com');
    await renderProposal(projectId, proposal.id);
    expect(screen.getByTestId('vote-not-open')).toHaveTextContent('You are a voter too');
  });

  it('lets the Project Manager vote too and still shows the manager buttons', async () => {
    const { projectId, proposal } = await createOpenProposal();
    await loginAs('moeez@example.com');
    await renderProposal(projectId, proposal.id);
    await connectDev(0);

    expect(screen.getByTestId('pm-actions')).toBeInTheDocument();
    expect(screen.getByTestId('vote-section')).toBeInTheDocument();
    await userEvent.click(screen.getAllByTestId('vote-option')[1]);
    await userEvent.click(screen.getByTestId('vote-submit'));
    await waitFor(() => expect(screen.getByTestId('tx-phase')).toHaveTextContent('Confirmed'));
    expect(await screen.findByTestId('already-voted')).toBeInTheDocument();
    expect(screen.getByTestId('ballots')).toHaveTextContent('1 of 5 voters');
  });

  it('shows the chain error when a wallet that is not on the voter list votes', async () => {
    const { projectId, proposal } = await createOpenProposal();
    await loginAs('arjun@example.com');
    await renderProposal(projectId, proposal.id);
    await connectDev(8);
    expect(screen.getByTestId('vote-wallet-mismatch')).toBeInTheDocument();
    await userEvent.click(screen.getAllByTestId('vote-option')[0]);
    await userEvent.click(screen.getByTestId('vote-submit'));
    await waitFor(() => expect(screen.getByTestId('tx-error')).toHaveTextContent('not on the voter list'));
  });

  it('warns that the vote will be refused after the end time', async () => {
    const { projectId, proposal } = await createOpenProposal();
    await loginAs('ridam@example.com');
    await renderProposal(projectId, proposal.id);
    await connectDev(2);
    await userEvent.click(screen.getAllByTestId('vote-option')[0]);
    const { mockChainTools } = await import('@/lib/wallet/mock');
    await mockChainTools.increaseTime(7200);
    await userEvent.click(screen.getByTestId('vote-submit'));
    await waitFor(() => expect(screen.getByTestId('tx-error')).toHaveTextContent('Voting is not possible right now'));
  });

  it('tells a member without a wallet on the voter list that they cannot vote', async () => {
    const { projectId, proposal } = await createOpenProposal();
    const pm = await getApi().login({ email: 'moeez@example.com', password: 'Passw0rd!' });
    window.localStorage.setItem('sprintballot.token', pm.token);
    const invite = await getApi().createInvitation(projectId, { name: 'Gina', email: 'gina@example.com' });
    const joined = await getApi().acceptInvitation(new URL(invite.inviteUrl!).searchParams.get('token')!, 'longenough');
    window.localStorage.setItem('sprintballot.token', joined.token);
    await renderProposal(projectId, proposal.id);
    expect(await screen.findByTestId('not-a-voter')).toBeInTheDocument();
  });
});
