// The dashboard: deleting a project that is not on the blockchain, in mock mode, through the confirm dialog.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDraftProposal, createOpenProposal, freshMock, loginAs } from '@/test/helpers';

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
}));

import { Providers } from '@/context/Providers';
import { getApi } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import DashboardPage from './dashboard/page';

beforeEach(async () => {
  await freshMock();
  nav.push.mockReset();
});

async function renderDashboard() {
  render(<Providers><DashboardPage /></Providers>);
  await screen.findAllByTestId('project-card');
}
const cardOf = (title: string) => screen.getAllByTestId('project-card').find((c) => within(c).queryByText(title))!;

describe('deleting a project from the dashboard', () => {
  it('asks in a dialog first, deletes after the person confirms, and says so in a toast', async () => {
    await loginAs('moeez@example.com');
    await getApi().createProject({ name: 'Scratch project' });
    await renderDashboard();
    expect(screen.getAllByTestId('project-card')).toHaveLength(2);
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();

    await userEvent.click(within(cardOf('Scratch project')).getByTestId('project-delete'));
    const dialog = screen.getByTestId('delete-dialog');
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveTextContent('Delete “Scratch project”?');
    expect(dialog).toHaveTextContent('It cannot be undone.');
    expect(screen.getAllByTestId('project-card')).toHaveLength(2); // nothing is deleted yet

    await userEvent.click(screen.getByTestId('delete-dialog-confirm'));
    await waitFor(() => expect(screen.getAllByTestId('project-card')).toHaveLength(1));
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('project-deleted')).toHaveTextContent('"Scratch project" was deleted.');
    expect(screen.getByText('E-Commerce Application')).toBeInTheDocument();
    expect((await getApi().listProjects()).map((p) => p.name)).toEqual(['E-Commerce Application']);
  });

  it('puts the focus on Cancel, so Enter does not delete by accident', async () => {
    await loginAs('moeez@example.com');
    await getApi().createProject({ name: 'Keep me' });
    await renderDashboard();
    await userEvent.click(within(cardOf('Keep me')).getByTestId('project-delete'));
    expect(screen.getByTestId('delete-dialog-cancel')).toHaveFocus();
  });

  it('does nothing when the person cancels, presses Escape, or clicks outside the dialog', async () => {
    await loginAs('moeez@example.com');
    await getApi().createProject({ name: 'Keep me' });
    await renderDashboard();
    const open = () => userEvent.click(within(cardOf('Keep me')).getByTestId('project-delete'));

    await open();
    await userEvent.click(screen.getByTestId('delete-dialog-cancel'));
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();

    await open();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();

    await open();
    await userEvent.click(screen.getByTestId('delete-dialog-backdrop'));
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();

    expect(screen.getAllByTestId('project-card')).toHaveLength(2);
    expect(screen.queryByTestId('project-deleted')).not.toBeInTheDocument();
    expect(await getApi().listProjects()).toHaveLength(2);
  });

  it('keeps Tab inside the dialog', async () => {
    await loginAs('moeez@example.com');
    await getApi().createProject({ name: 'Keep me' });
    await renderDashboard();
    await userEvent.click(within(cardOf('Keep me')).getByTestId('project-delete'));
    await userEvent.tab();
    expect(screen.getByTestId('delete-dialog-confirm')).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByTestId('delete-dialog-cancel')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByTestId('delete-dialog-confirm')).toHaveFocus();
  });

  it('can delete a project whose proposals are only drafts in the database', async () => {
    const { projectId } = await createDraftProposal();
    await loginAs('moeez@example.com');
    await renderDashboard();
    const button = within(screen.getByTestId('project-card')).getByTestId('project-delete');
    expect(button).toBeEnabled();
    await userEvent.click(button);
    await userEvent.click(screen.getByTestId('delete-dialog-confirm'));
    await waitFor(() => expect(screen.queryByTestId('project-card')).not.toBeInTheDocument());
    await expect(getApi().getProject(projectId)).rejects.toMatchObject({ status: 404 });
  });

  it('shows a disabled button, with the reason, for a project that is on the blockchain', async () => {
    await createOpenProposal();
    await loginAs('moeez@example.com');
    await renderDashboard();
    const button = within(screen.getByTestId('project-card')).getByTestId('project-delete');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-label', expect.stringContaining('blockchain'));
    await userEvent.click(button);
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('project-card')).toHaveLength(1);
  });

  it('closes the dialog and shows the reason in an error toast when the server refuses', async () => {
    await loginAs('moeez@example.com');
    await getApi().createProject({ name: 'Refused project' });
    await renderDashboard();
    vi.spyOn(getApi(), 'deleteProject').mockRejectedValue(new ApiError(409, 'PROJECT_ON_CHAIN', 'This project has a proposal on the blockchain, so it cannot be deleted.'));
    await userEvent.click(within(cardOf('Refused project')).getByTestId('project-delete'));
    await userEvent.click(screen.getByTestId('delete-dialog-confirm'));
    const toast = await screen.findByTestId('project-delete-error');
    expect(toast).toHaveAttribute('role', 'alert');
    expect(toast).toHaveTextContent('Could not delete the project');
    expect(toast).toHaveTextContent('has a proposal on the blockchain');
    expect(screen.queryByTestId('delete-dialog')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('project-card')).toHaveLength(2);
  });

  it('shows no delete button to a team member', async () => {
    await loginAs('arjun@example.com');
    await renderDashboard();
    expect(screen.queryAllByTestId('project-delete')).toHaveLength(0);
  });
});

describe('who sees the project manager parts of the dashboard', () => {
  it('shows the Project Manager the New project button and the "As PM" count', async () => {
    await loginAs('moeez@example.com');
    await renderDashboard();
    expect(screen.getByTestId('new-project')).toBeInTheDocument();
    expect(screen.getByText('As PM')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('new-project'));
    expect(screen.getByTestId('create-form')).toBeInTheDocument();
  });

  it('shows a team member their project only: no New project button, no create form, no "As PM"', async () => {
    await loginAs('arjun@example.com');
    await renderDashboard();
    expect(screen.getAllByTestId('project-card')).toHaveLength(1);
    expect(within(screen.getByTestId('project-card')).getByText('Team Member')).toBeInTheDocument();
    expect(screen.queryByTestId('new-project')).not.toBeInTheDocument();
    expect(screen.queryByTestId('create-form')).not.toBeInTheDocument();
    expect(screen.queryByText('As PM')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new project/i })).not.toBeInTheDocument();
  });

  it('tells a team member with no project to wait for their Project Manager', async () => {
    await loginAs('arjun@example.com');
    vi.spyOn(getApi(), 'listProjects').mockResolvedValue([]);
    render(<Providers><DashboardPage /></Providers>);
    expect(await screen.findByTestId('empty-hint')).toHaveTextContent('Your Project Manager will add you to a project');
    expect(screen.queryByTestId('new-project')).not.toBeInTheDocument();
  });
});
