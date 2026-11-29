// More page tests in mock mode: backlog, team and invitations, the proposal form.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freshMock, loginAs } from '@/test/helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), params: {} as Record<string, string>, search: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useParams: () => nav.params,
  useSearchParams: () => nav.search,
  usePathname: () => '/',
}));

import { Providers } from '@/context/Providers';
import { ProjectProvider } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { getApi } from '@/lib/api';
import { mockChainTools } from '@/lib/wallet/mock';
import { unixToLocalInput } from '@/lib/format';
import AcceptInvitePage from './accept-invite/page';
import BacklogPage from './projects/[id]/backlog/page';
import ProposalsPage from './projects/[id]/proposals/page';
import TeamPage from './projects/[id]/team/page';
import type { ReactNode } from 'react';

beforeEach(async () => {
  await freshMock();
  nav.push.mockReset();
  nav.search = new URLSearchParams();
});

function WithProject({ projectId, children }: { projectId: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading || !user) return <p>loading user</p>;
  return <ProjectProvider project={{ id: projectId, name: 'E-Commerce Application' }}>{children}</ProjectProvider>;
}

async function projectIdFor(email: string) {
  await loginAs(email);
  return (await getApi().listProjects())[0].id;
}

function renderPage(projectId: string, page: ReactNode) {
  nav.params = { id: projectId };
  return render(<Providers><WithProject projectId={projectId}>{page}</WithProject></Providers>);
}

describe('backlog page', () => {
  it('lets the Project Manager add an item with a dependency', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <BacklogPage />);
    await screen.findAllByTestId('item-row');
    await userEvent.click(screen.getByTestId('item-add-toggle'));
    const form = screen.getByTestId('item-form');
    await userEvent.type(within(form).getByTestId('item-title'), 'Wishlist');
    await userEvent.clear(within(form).getByTestId('item-points'));
    await userEvent.type(within(form).getByTestId('item-points'), '4');
    await userEvent.click(within(form).getAllByTestId('dep-option').find((o) => o.getAttribute('data-title') === 'Login')!);
    await userEvent.click(within(form).getByTestId('item-save'));
    await waitFor(() => expect(screen.getAllByTestId('item-row')).toHaveLength(7));
    const row = screen.getAllByTestId('item-row').find((r) => r.textContent?.includes('Wishlist'))!;
    expect(within(row).getByTestId('item-story-points')).toHaveTextContent('4');
    expect(within(row).getByTestId('item-dependencies')).toHaveTextContent('Needs first: Login');
  });

  it('does not accept story points outside 1 to 100', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <BacklogPage />);
    await screen.findAllByTestId('item-row');
    await userEvent.click(screen.getByTestId('item-add-toggle'));
    const form = screen.getByTestId('item-form');
    await userEvent.type(within(form).getByTestId('item-title'), 'Too big');
    await userEvent.clear(within(form).getByTestId('item-points'));
    await userEvent.type(within(form).getByTestId('item-points'), '101');
    await userEvent.click(within(form).getByTestId('item-save'));
    // The browser's own form check stops the submit and marks the field as invalid.
    expect(within(form).getByTestId('item-points')).toBeInvalid();
    expect(screen.getAllByTestId('item-row')).toHaveLength(6);
  });

  it('shows the dependency loop error from the API', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <BacklogPage />);
    const rows = await screen.findAllByTestId('item-row');
    const registration = rows.find((r) => r.textContent?.includes('User Registration'))!;
    await userEvent.click(within(registration).getByTestId('item-edit'));
    const editForm = await screen.findByTestId('item-edit-form');
    await userEvent.click(within(editForm).getAllByTestId('dep-option').find((o) => o.getAttribute('data-title') === 'Login')!);
    await userEvent.click(within(editForm).getByTestId('item-save'));
    expect(await within(editForm).findByTestId('item-error')).toHaveTextContent('loop');
  });

  it('shows a Team Member the items without any edit controls', async () => {
    const id = await projectIdFor('arjun@example.com');
    renderPage(id, <BacklogPage />);
    await screen.findAllByTestId('item-row');
    expect(screen.queryByTestId('item-form')).not.toBeInTheDocument();
    expect(screen.queryByTestId('item-edit')).not.toBeInTheDocument();
    expect(screen.queryByTestId('item-delete')).not.toBeInTheDocument();
  });
});

describe('team page', () => {
  it('shows wallet status and lets the PM create an invitation', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <TeamPage />);
    await screen.findAllByTestId('member-row');
    expect(screen.getAllByTestId('wallet-linked')).toHaveLength(5);
    await userEvent.type(screen.getByTestId('invite-name'), 'Frank');
    await userEvent.type(screen.getByTestId('invite-email-input'), 'frank@example.com');
    await userEvent.click(screen.getByTestId('invite-send'));
    expect(await screen.findByTestId('invite-url')).toHaveTextContent('/accept-invite?token=');
  });

  it('tells the PM when the invited person already has an account, so no new password is needed', async () => {
    const id = await projectIdFor('moeez@example.com');
    const second = await getApi().createProject({ name: 'Second Project' });
    expect(second.id).not.toBe(id);
    renderPage(second.id, <TeamPage />);
    await screen.findAllByTestId('member-row');
    await userEvent.type(screen.getByTestId('invite-name'), 'Arjun');
    await userEvent.type(screen.getByTestId('invite-email-input'), 'arjun@example.com');
    await userEvent.click(screen.getByTestId('invite-send'));
    expect(await screen.findByTestId('invite-existing-note')).toHaveTextContent('existing password');
  });

  it('hides the invite form from a Team Member', async () => {
    const id = await projectIdFor('arjun@example.com');
    renderPage(id, <TeamPage />);
    await screen.findAllByTestId('member-row');
    expect(screen.queryByTestId('invite-send')).not.toBeInTheDocument();
  });
});

describe('accept invitation page', () => {
  it('creates the account from a valid link', async () => {
    const id = await projectIdFor('moeez@example.com');
    const invite = await getApi().createInvitation(id, { name: 'Frank', email: 'frank@example.com' });
    nav.search = new URLSearchParams({ token: new URL(invite.inviteUrl!).searchParams.get('token')! });
    window.localStorage.removeItem('sprintballot.token');
    render(<Providers><AcceptInvitePage /></Providers>);
    expect(await screen.findByTestId('invite-project')).toHaveTextContent('E-Commerce Application');
    expect(screen.getByTestId('invite-email')).toHaveTextContent('frank@example.com');
    await userEvent.type(screen.getByTestId('invite-password'), 'longenough');
    await userEvent.type(screen.getByTestId('invite-password-repeat'), 'different1');
    await userEvent.click(screen.getByTestId('invite-submit'));
    expect(await screen.findByTestId('invite-error')).toHaveTextContent('not the same');
    await userEvent.clear(screen.getByTestId('invite-password-repeat'));
    await userEvent.type(screen.getByTestId('invite-password-repeat'), 'longenough');
    await userEvent.click(screen.getByTestId('invite-submit'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/dashboard'));
  });

  it('refuses an unknown link', async () => {
    nav.search = new URLSearchParams({ token: 'nope' });
    render(<Providers><AcceptInvitePage /></Providers>);
    expect(await screen.findByTestId('invite-invalid')).toHaveTextContent('not valid');
  });

  it('asks a person who already has an account for the password they have, and adds the second project', async () => {
    // Moeez makes a second project and invites Arjun, who already has an account (and a password) from the first one.
    const moeezProject = await projectIdFor('moeez@example.com');
    const second = await getApi().createProject({ name: 'Second Project' });
    expect(second.id).not.toBe(moeezProject);
    const invite = await getApi().createInvitation(second.id, { name: 'Arjun', email: 'arjun@example.com' });
    expect(invite.existingAccount).toBe(true);
    nav.search = new URLSearchParams({ token: new URL(invite.inviteUrl!).searchParams.get('token')! });
    window.localStorage.removeItem('sprintballot.token');
    render(<Providers><AcceptInvitePage /></Providers>);

    expect(await screen.findByTestId('invite-existing')).toHaveTextContent('do not need a new password');
    expect(screen.getByTestId('invite-project')).toHaveTextContent('Second Project');
    expect(screen.queryByTestId('invite-password-repeat')).not.toBeInTheDocument();   // no "repeat password": nothing new is created
    expect(screen.getByTestId('invite-submit')).toHaveTextContent('Join the project');

    await userEvent.type(screen.getByTestId('invite-password'), 'not-my-password');
    await userEvent.click(screen.getByTestId('invite-submit'));
    expect(await screen.findByTestId('invite-error')).toHaveTextContent('not the password of your existing');
    expect(nav.push).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByTestId('invite-password'));
    await userEvent.type(screen.getByTestId('invite-password'), 'Passw0rd!');
    await userEvent.click(screen.getByTestId('invite-submit'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/dashboard'));
    const names = (await getApi().listProjects()).map((p) => p.name).sort();
    expect(names).toEqual(['E-Commerce Application', 'Second Project']);
  });
});

describe('create proposal form', () => {
  it('prefills the times from the chain clock, not the computer clock', async () => {
    await mockChainTools.increaseTime(10 * 86400);
    const chainNow = await mockChainTools.latestTimestamp();
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <ProposalsPage />);
    await userEvent.click(await screen.findByTestId('proposal-add-toggle'));
    const start = (await screen.findByTestId('proposal-start')) as HTMLInputElement;
    await waitFor(() => expect(start.value).toBe(unixToLocalInput(chainNow)));
    expect((screen.getByTestId('proposal-end') as HTMLInputElement).value).toBe(unixToLocalInput(chainNow + 86400));
    expect((screen.getByTestId('proposal-quorum') as HTMLInputElement).value).toBe('3');
  });

  // Opens the form with three items chosen (the form allows 3 picks per voter) and a title typed, so only the dates are left to test.
  async function openFormReady() {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <ProposalsPage />);
    await userEvent.click(await screen.findByTestId('proposal-add-toggle'));
    await userEvent.type(await screen.findByTestId('proposal-title'), 'Date check');
    const options = await screen.findAllByTestId('proposal-item-option');
    await userEvent.click(options[0]);
    await userEvent.click(options[1]);
    await userEvent.click(options[2]);
    const start = (await screen.findByTestId('proposal-start')) as HTMLInputElement;
    await waitFor(() => expect(start.value).not.toBe(''));
    return { id, start, end: screen.getByTestId('proposal-end') as HTMLInputElement };
  }
  const setValue = (el: HTMLInputElement, value: string) => fireEvent.change(el, { target: { value } });
  const pastLocal = (days: number) => unixToLocalInput(Math.floor(Date.now() / 1000) - days * 86400);
  const futureLocal = (days: number) => unixToLocalInput(Math.floor(Date.now() / 1000) + days * 86400);

  it('does not offer dates that have already gone: the pickers start at today', async () => {
    const { start, end } = await openFormReady();
    const earliest = unixToLocalInput(Math.floor(Date.now() / 1000) - 120); // allow for the minute turning over
    expect(start.min >= earliest).toBe(true);
    expect(end.min >= earliest).toBe(true);
    expect(start.min.slice(0, 10)).toBe(unixToLocalInput(Math.floor(Date.now() / 1000)).slice(0, 10));
    // The end picker starts at the chosen start when that is later than now.
    setValue(start, futureLocal(3));
    await waitFor(() => expect(end.min).toBe(futureLocal(3)));
  });

  it('refuses a start in the past (yesterday, last year) with a plain message', async () => {
    const { id, start, end } = await openFormReady();
    for (const past of [pastLocal(1), pastLocal(3), '2024-01-15T10:00']) {
      setValue(start, past);
      setValue(end, futureLocal(2));
      await userEvent.click(screen.getByTestId('proposal-create'));
      expect(await screen.findByTestId('proposal-form-error')).toHaveTextContent('The start time is in the past');
    }
    expect(await getApi().listProposals(id)).toHaveLength(0);
  });

  it('refuses an end in the past', async () => {
    const { id, start, end } = await openFormReady();
    setValue(start, unixToLocalInput(Math.floor(Date.now() / 1000)));
    setValue(end, pastLocal(1));
    await userEvent.click(screen.getByTestId('proposal-create'));
    expect(await screen.findByTestId('proposal-form-error')).toHaveTextContent('The end time is in the past');
    expect(await getApi().listProposals(id)).toHaveLength(0);
  });

  it('saves the proposal with the prefilled dates (now, and 24 hours later)', async () => {
    const { id } = await openFormReady();
    await userEvent.click(screen.getByTestId('proposal-create'));
    await waitFor(async () => expect(await getApi().listProposals(id)).toHaveLength(1));
    expect(screen.queryByTestId('proposal-form-error')).not.toBeInTheDocument();
  });

  it('keeps the order of the chosen items and lets the PM move them', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <ProposalsPage />);
    await userEvent.click(await screen.findByTestId('proposal-add-toggle'));
    const options = await screen.findAllByTestId('proposal-item-option');
    const pick = (t: string) => options.find((o) => o.getAttribute('data-title') === t)!;
    await userEvent.click(pick('Payment'));
    await userEvent.click(pick('Login'));
    await userEvent.click(pick('Notifications'));
    const order = () => screen.getAllByTestId('proposal-order-row').map((r) => r.textContent?.replace(/^\d+\./, '').replace(/UpDown/, '').trim());
    expect(order()).toEqual(['Payment', 'Login', 'Notifications']);
    await userEvent.click(screen.getAllByTestId('proposal-move-up')[2]);
    expect(order()).toEqual(['Payment', 'Notifications', 'Login']);
  });

  it('asks for at least two items', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <ProposalsPage />);
    await userEvent.click(await screen.findByTestId('proposal-add-toggle'));
    await userEvent.type(await screen.findByTestId('proposal-title'), 'Too few');
    await userEvent.click(screen.getAllByTestId('proposal-item-option')[0]);
    await userEvent.click(screen.getByTestId('proposal-create'));
    expect(await screen.findByTestId('proposal-form-error')).toHaveTextContent('between 2 and 32');
  });

  it('shows a capacity hint that follows the chosen items and the number of picks', async () => {
    const id = await projectIdFor('moeez@example.com');
    renderPage(id, <ProposalsPage />);
    await userEvent.click(await screen.findByTestId('proposal-add-toggle'));
    const options = await screen.findAllByTestId('proposal-item-option');
    const pick = (t: string) => options.find((o) => o.getAttribute('data-title') === t)!;
    expect(screen.queryByTestId('capacity-hint')).not.toBeInTheDocument();

    await userEvent.click(pick('Payment')); // 8 points
    await userEvent.click(pick('Shopping Cart')); // 8 points: 16 in total, the sprint holds 20
    expect(screen.getByTestId('capacity-hint')).toHaveTextContent('add up to 16 points');
    expect(screen.getByTestId('capacity-hint')).toHaveTextContent('cannot be full');

    await userEvent.click(pick('Login')); // 5 points: 8 + 8 + 5 = 21, so 3 picks can cover the capacity
    expect(screen.getByTestId('capacity-hint')).toHaveTextContent('can cover the whole capacity');

    await userEvent.clear(screen.getByTestId('proposal-max'));
    await userEvent.type(screen.getByTestId('proposal-max'), '2');
    expect(screen.getByTestId('capacity-hint')).toHaveTextContent('at most 16');
    expect(screen.getByTestId('capacity-hint')).toHaveTextContent('allow at least 3 picks');
  });

  it('is not shown to a Team Member', async () => {
    const id = await projectIdFor('arjun@example.com');
    renderPage(id, <ProposalsPage />);
    await screen.findByTestId('empty-state');
    expect(screen.queryByTestId('proposal-form')).not.toBeInTheDocument();
  });
});
