import fixture from '../../../../shared/fixtures/ecommerce.json';
import { beforeEach, describe, expect, it } from 'vitest';
import { getApi } from '@/lib/api';
import { setToken } from '@/lib/api/tokenStore';
import { castVote, createDraftProposal, createOpenProposal, freshMock, loginAs } from '@/test/helpers';
import { createMockSession, mockChainTools } from '@/lib/wallet/mock';

beforeEach(freshMock);

describe('mock API', () => {
  it('rejects a wrong password and unknown token', async () => {
    await expect(getApi().login({ email: 'moeez@example.com', password: 'nope' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    setToken('garbage');
    await expect(getApi().me()).rejects.toMatchObject({ status: 401 });
  });

  it('lets a Project Manager sign up and see an empty project list', async () => {
    const res = await getApi().signup({ name: 'New PM', email: 'new@example.com', password: 'longenough' });
    setToken(res.token);
    expect(await getApi().listProjects()).toEqual([]);
  });

  it('hides another project from a non-member with 404', async () => {
    await loginAs('moeez@example.com');
    const [project] = await getApi().listProjects();
    const res = await getApi().signup({ name: 'Other', email: 'other@example.com', password: 'longenough' });
    setToken(res.token);
    await expect(getApi().listItems(project.id)).rejects.toMatchObject({ status: 404 });
  });

  it('only lets the Project Manager add items', async () => {
    await loginAs('arjun@example.com');
    const [project] = await getApi().listProjects();
    await expect(getApi().createItem(project.id, { title: 'X', storyPoints: 2 })).rejects.toMatchObject({ status: 403 });
  });

  it('refuses a dependency loop', async () => {
    await loginAs('moeez@example.com');
    const api = getApi();
    const [project] = await api.listProjects();
    const items = await api.listItems(project.id);
    const registration = items.find((i) => i.title === 'User Registration')!;
    const login = items.find((i) => i.title === 'Login')!;
    await expect(api.setDependencies(registration.id, [login.id])).rejects.toMatchObject({ code: 'CIRCULAR_DEPENDENCY' });
    await expect(api.setDependencies(login.id, [login.id])).rejects.toMatchObject({ code: 'INVALID_DEPENDENCY' });
  });

  it('invites a member who then accepts and joins', async () => {
    await loginAs('moeez@example.com');
    const api = getApi();
    const [project] = await api.listProjects();
    const invite = await api.createInvitation(project.id, { name: 'Frank', email: 'frank@example.com' });
    const token = new URL(invite.inviteUrl!).searchParams.get('token')!;
    expect((await api.invitationInfo(token)).projectName).toBe('E-Commerce Application');
    const res = await api.acceptInvitation(token, 'longenough');
    setToken(res.token);
    expect((await api.me()).projects[0].role).toBe('TEAM_MEMBER');
    await expect(api.invitationInfo(token)).rejects.toMatchObject({ status: 410 });
  });

  it('deletes a project that is not on the chain together with its data, and refuses one that is', async () => {
    await loginAs('moeez@example.com');
    const api = getApi();
    const scratch = await api.createProject({ name: 'Scratch' });
    const item = await api.createItem(scratch.id, { title: 'A', storyPoints: 2 });
    expect(item.projectId).toBe(scratch.id);
    await api.deleteProject(scratch.id);
    await expect(api.getProject(scratch.id)).rejects.toMatchObject({ status: 404 });
    expect((await api.listProjects()).map((p) => p.name)).toEqual(['E-Commerce Application']);

    const { projectId } = await createOpenProposal();
    expect((await api.listProjects())[0].hasChainProposals).toBe(true);
    await expect(api.deleteProject(projectId)).rejects.toMatchObject({ status: 409, code: 'PROJECT_ON_CHAIN' });
    expect((await api.listItems(projectId)).length).toBe(6);
  });

  it('only lets a manager account create projects, and makes invited people team members only', async () => {
    await loginAs('arjun@example.com');
    expect((await getApi().me()).canCreateProjects).toBe(false);
    await expect(getApi().createProject({ name: 'Mine' })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(await getApi().listProjects()).toHaveLength(1);

    await loginAs('moeez@example.com');
    expect((await getApi().me()).canCreateProjects).toBe(true);
    const [project] = await getApi().listProjects();
    const invite = await getApi().createInvitation(project.id, { name: 'Frank', email: 'frank@example.com' });
    const token = new URL(invite.inviteUrl!).searchParams.get('token')!;
    const accepted = await getApi().acceptInvitation(token, 'longenough');
    setToken(accepted.token);
    expect((await getApi().me()).canCreateProjects).toBe(false);
    await expect(getApi().createProject({ name: 'Frank project' })).rejects.toMatchObject({ status: 403 });
  });

  it('only lets the Project Manager delete a project', async () => {
    await loginAs('arjun@example.com');
    const [project] = await getApi().listProjects();
    await expect(getApi().deleteProject(project.id)).rejects.toMatchObject({ status: 403 });
  });

  it('lets two accounts use the same wallet, but puts that wallet on a voter list only once', async () => {
    // Arjun switches to Account #0, the Project Manager\'s wallet. The contract refuses the same address twice.
    await loginAs('arjun@example.com');
    await getApi().linkWallet({ address: createMockSession(0).address, signature: 'mock-sig' });
    expect((await getApi().me()).walletAddress).toBe(createMockSession(0).address);

    const { proposal } = await createDraftProposal({ quorum: 3 });
    expect(proposal.voters).toHaveLength(4);                                   // five accounts, four different wallets
    expect(proposal.voters.map((v) => v.name)).toContain('Moeez');             // the Project Manager joined first
    expect(proposal.voters.map((v) => v.name)).not.toContain('Arjun');
    // The quorum can be at most the number of wallets, not the number of accounts.
    await expect(createDraftProposal({ quorum: 5 })).rejects.toMatchObject({ status: 400 });
  });

  it('runs the whole voting flow and gives the expected sprint', async () => {
    const { proposal } = await createOpenProposal({ quorum: 3, max: 3 });
    expect(proposal.status).toBe('OPEN');
    expect(proposal.voters).toHaveLength(5); // the Project Manager and four team members
    expect(proposal.counts).toBeNull(); // hidden while voting is open

    // positions: 0 registration, 1 login, 2 search, 3 cart, 4 payment, 5 notifications
    await castVote(1, proposal.onchainId, [1, 2, 4]);
    await castVote(2, proposal.onchainId, [1, 2, 4]);
    await castVote(3, proposal.onchainId, [1, 2, 3]);
    await castVote(4, proposal.onchainId, [4, 3, 5]);
    await castVote(0, proposal.onchainId, [1]); // the Project Manager (account #0) votes for Login too

    await mockChainTools.increaseTime(7200);
    const pm = createMockSession(0);
    await pm.sendGovernanceCall({ method: 'closeProposal', args: [proposal.onchainId] }, () => {});
    const closed = await getApi().syncProposal(proposal.id);
    expect(closed.status).toBe('CLOSED');
    expect(closed.counts).toEqual([0, 4, 3, 2, 3, 1]);

    const fin = await pm.sendGovernanceCall({ method: 'finalise', args: [proposal.onchainId] }, () => {});
    const done = await getApi().syncProposal(proposal.id, fin.hash);
    expect(done.status).toBe('FINALISED');
    const d = done.decision!;
    expect(d.selected.map((s) => s.title)).toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(d.totalPoints).toBe(fixture.expectedTotalPoints);
    expect(d.skipped.map((s) => s.reason)).toEqual(['DOES_NOT_FIT', 'DOES_NOT_FIT']);

    const history = await getApi().getHistory(proposal.projectId);
    expect(history).toHaveLength(1);
    expect(history[0].decision.resultHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await getApi().getDecision(proposal.id)).toEqual(d);
  });
});
