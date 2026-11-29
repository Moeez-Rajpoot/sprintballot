// Shared helpers for the tests that use the mock mode.
import { clearToken, setToken } from '@/lib/api/tokenStore';
import { getApi } from '@/lib/api';
import { createCall } from '@/components/PmActions';
import { resetMock } from '@/lib/mock/mockDb';
import { createMockSession } from '@/lib/wallet/mock';
import { mockChainTools } from '@/lib/wallet/mock';
import type { Proposal } from '@/lib/types';

export async function freshMock() {
  window.localStorage.clear();
  clearToken();
  resetMock();
}

export async function loginAs(email: string) {
  const { token } = await getApi().login({ email, password: 'Passw0rd!' });
  setToken(token);
}

// The 6 fixture items in candidate order: registration, login, search, cart, payment, notifications.
export async function setupProject() {
  await loginAs('moeez@example.com');
  const api = getApi();
  const [project] = await api.listProjects();
  const items = await api.listItems(project.id);
  const [sprint] = await api.listSprints(project.id);
  const byTitle = (t: string) => items.find((i) => i.title === t)!.id;
  const order = ['User Registration', 'Login', 'Product Search', 'Shopping Cart', 'Payment', 'Notifications'].map(byTitle);
  return { api, project, items, sprint, order };
}

export async function createDraftProposal(opts: { quorum?: number; max?: number } = {}): Promise<{ projectId: string; proposal: Proposal }> {
  const { api, project, sprint, order } = await setupProject();
  const now = await mockChainTools.latestTimestamp();
  const proposal = await api.createProposal(project.id, {
    title: 'Sprint 1 priorities', sprintId: sprint.id, itemIds: order, maxSelections: opts.max ?? 3, quorum: opts.quorum ?? 3,
    startTime: new Date(now * 1000).toISOString(), endTime: new Date((now + 3600) * 1000).toISOString(),
  });
  return { projectId: project.id, proposal };
}

// Creates the proposal on the pretend chain and opens it, like the PM would do in the browser.
export async function createOpenProposal(opts: { quorum?: number; max?: number } = {}) {
  const { projectId, proposal } = await createDraftProposal(opts);
  const api = getApi();
  const pm = createMockSession(0);
  const created = await pm.sendGovernanceCall(createCall(proposal), () => {});
  const synced = await api.syncProposal(proposal.id, created.hash);
  await pm.sendGovernanceCall({ method: 'openProposal', args: [synced.onchainId] }, () => {});
  const opened = await api.syncProposal(proposal.id);
  return { projectId, proposal: opened };
}

export async function castVote(accountIndex: number, onchainId: number | string | null, selections: number[]) {
  await createMockSession(accountIndex).sendGovernanceCall({ method: 'vote', args: [onchainId, selections] }, () => {});
}
