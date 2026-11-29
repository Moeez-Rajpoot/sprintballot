// Helpers that talk to the API the way a front end would.
import { BaseWallet, Wallet } from 'ethers';
import request from 'supertest';
import { createApp } from '../../src/app';
import { closePool, getPool } from '../../src/db';
import type { GovernanceReader } from '../../src/chain/governanceReader';
import { FakeChain } from './fakeChain';

export const PASSWORD = 'Passw0rd!';
export type App = ReturnType<typeof createApp>;

export function makeApp(reader: GovernanceReader = new FakeChain()): App {
  return createApp({ reader });
}

export async function resetData() {
  await getPool().query(
    `TRUNCATE users, projects, project_members, invitations, dev_mailbox, backlog_items, item_dependencies,
     sprints, proposals, proposal_candidates, proposal_voters, decisions CASCADE`,
  );
}
export const shutdown = closePool;

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function signup(app: App, email: string, name = 'Test User') {
  const res = await request(app).post('/api/auth/signup').send({ name, email, password: PASSWORD });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.token as string, userId: res.body.user.id as string };
}

export async function login(app: App, email: string, password = PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return res.body.token as string;
}

export async function createProject(app: App, token: string, name = 'Demo Project') {
  const res = await request(app).post('/api/projects').set(bearer(token)).send({ name });
  return res.body.id as string;
}

// Links a wallet the real way: ask for a nonce, sign the message, send the signature.
export async function linkWallet(app: App, token: string, wallet: BaseWallet) {
  const nonce = await request(app).get('/api/me/wallet-nonce').set(bearer(token));
  const signature = await wallet.signMessage(nonce.body.message);
  return request(app).put('/api/me/wallet').set(bearer(token)).send({ address: wallet.address, signature });
}

// Invites a person and accepts the invitation. Returns the new member's token and id.
export async function addMember(app: App, pmToken: string, projectId: string, name: string, email: string, wallet?: BaseWallet) {
  const invite = await request(app).post(`/api/projects/${projectId}/invitations`).set(bearer(pmToken)).send({ name, email });
  if (invite.status !== 201) throw new Error(`invite failed: ${invite.status}`);
  const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
  const accepted = await request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD });
  if (accepted.status !== 201) throw new Error(`accept failed: ${accepted.status}`);
  const member = { token: accepted.body.token as string, userId: accepted.body.user.id as string, wallet };
  if (wallet) await linkWallet(app, member.token, wallet);
  return member;
}

export async function addItem(app: App, token: string, projectId: string, title: string, storyPoints = 3) {
  const res = await request(app).post(`/api/projects/${projectId}/items`).set(bearer(token)).send({ title, storyPoints });
  return res.body.id as string;
}

export async function addSprint(app: App, token: string, projectId: string, capacity = 20) {
  const res = await request(app).post(`/api/projects/${projectId}/sprints`).set(bearer(token)).send({ name: 'Sprint 1', capacity });
  return res.body.id as string;
}

// A project with a manager, N team members with wallets, some items and a sprint.
export async function makeProjectWithTeam(app: App, opts: { members?: number; items?: number; capacity?: number } = {}) {
  const tag = Math.random().toString(36).slice(2, 8);
  const pm = await signup(app, `pm-${tag}@example.com`, 'Pat Manager');
  const projectId = await createProject(app, pm.token);
  const members = [];
  for (let i = 0; i < (opts.members ?? 3); i++) {
    members.push(await addMember(app, pm.token, projectId, `Member ${i + 1}`, `m${i + 1}-${tag}@example.com`, Wallet.createRandom()));
  }
  const itemIds: string[] = [];
  for (let i = 0; i < (opts.items ?? 3); i++) itemIds.push(await addItem(app, pm.token, projectId, `Item ${i + 1}`, 3));
  const sprintId = await addSprint(app, pm.token, projectId, opts.capacity ?? 20);
  return { pm, projectId, members, itemIds, sprintId };
}

export function proposalBody(sprintId: string, itemIds: string[], extra: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    title: 'Sprint 1 priorities',
    sprintId,
    itemIds,
    maxSelections: 2,
    quorum: 1,
    startTime: new Date((now - 60) * 1000).toISOString(),
    endTime: new Date((now + 3600) * 1000).toISOString(),
    ...extra,
  };
}

export async function createProposal(app: App, token: string, projectId: string, body: object) {
  return request(app).post(`/api/projects/${projectId}/proposals`).set(bearer(token)).send(body);
}

export { request };
