// A tiny client for the REST API, and a "world" builder that sets up a project like the demo.
import { randomUUID } from 'node:crypto';
import { Wallet } from 'ethers';
import { inject } from 'vitest';
import pg from 'pg';
import { loadFixture } from './paths.ts';
import { TEST_DATABASE_URL } from './stack.ts';
import { accounts, newProvider } from './chain.ts';

export interface Reply<T = any> { status: number; body: T }

export class Api {
  constructor(public baseUrl: string = inject('stack').apiUrl) {}

  async call<T = any>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<Reply<T>> {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    let body: any = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: res.status, body };
  }
  get = <T = any>(path: string, token?: string) => this.call<T>('GET', path, { token });
  post = <T = any>(path: string, body?: unknown, token?: string) => this.call<T>('POST', path, { token, body: body ?? {} });
  put = <T = any>(path: string, body: unknown, token?: string) => this.call<T>('PUT', path, { token, body });
  patch = <T = any>(path: string, body: unknown, token?: string) => this.call<T>('PATCH', path, { token, body });
  del = <T = any>(path: string, token?: string) => this.call<T>('DELETE', path, { token });
}

export const PASSWORD = 'Passw0rd!';
export const uniqueEmail = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

// Sign a new Project Manager up and return the token.
export async function signUpManager(api: Api, label = 'pm') {
  const email = uniqueEmail(label);
  const res = await api.post('/auth/signup', { name: `Manager ${label}`, email, password: PASSWORD });
  if (res.status >= 300) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  const login = await api.post('/auth/login', { email, password: PASSWORD });
  return { email, token: login.body.token as string, user: login.body.user };
}

// Link a Hardhat account to a user: ask for a nonce, sign the message, send the signature.
export async function linkWallet(api: Api, token: string, wallet: { address: string; signMessage(message: string): Promise<string> }) {
  const nonce = await api.get('/me/wallet-nonce', token);
  const signature = await wallet.signMessage(nonce.body.message);
  return api.put('/me/wallet', { address: wallet.address, signature }, token);
}

// Invite a person, read the link from the response and accept it. Returns the new member's token.
export async function inviteAndAccept(api: Api, pmToken: string, projectId: string, name: string, email: string) {
  const invite = await api.post(`/projects/${projectId}/invitations`, { name, email }, pmToken);
  if (invite.status >= 300) throw new Error(`invite failed: ${invite.status} ${JSON.stringify(invite.body)}`);
  const inviteToken = new URL(invite.body.inviteUrl).searchParams.get('token')!;
  const accepted = await api.post(`/invitations/${inviteToken}/accept`, { password: PASSWORD });
  if (accepted.status >= 300) throw new Error(`accept failed: ${accepted.status} ${JSON.stringify(accepted.body)}`);
  return { token: accepted.body.token as string, user: accepted.body.user, inviteToken, inviteUrl: invite.body.inviteUrl as string };
}

export interface World {
  api: Api;
  pm: { email: string; token: string };
  projectId: string;
  sprintId: string;
  items: Record<string, string>;   // fixture item key (e.g. "login") -> database item id
  members: Record<string, { token: string; email: string; userId: string; wallet: Wallet }>;
  fixture: any;
  ballots: any;
}

const MEMBER_NAMES = ['alice', 'bob', 'carol', 'dave', 'erin'];

// A wallet can belong to one account only. Every test world uses Hardhat accounts #1..#5, so the
// previous world gives them up first (a direct database update, test set-up only).
async function releaseWallets(addresses: string[]) {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
  try {
    await pool.query('UPDATE users SET wallet_address = NULL WHERE lower(wallet_address) = ANY($1)', [addresses.map((a) => a.toLowerCase())]);
  } finally { await pool.end(); }
}

// A project like the demo seed: PM, six backlog items with dependencies, Sprint 1 (capacity 20),
// five invited team members whose wallets are Hardhat accounts #1..#5.
export async function createWorld(api: Api, options: { members?: number } = {}): Promise<World> {
  const fixture = loadFixture('ecommerce');
  const ballots = loadFixture('ecommerce_ballots');
  const pm = await signUpManager(api, 'world');
  const project = await api.post('/projects', { name: 'E-Commerce Application', description: 'Integration test project' }, pm.token);
  const projectId = project.body.id as string;

  const items: Record<string, string> = {};
  for (const item of fixture.items) {
    const res = await api.post(`/projects/${projectId}/items`, { title: item.title, description: `${item.title} (test)`, storyPoints: item.storyPoints }, pm.token);
    items[item.id] = res.body.id;
  }
  for (const item of fixture.items) {
    if (item.dependsOn.length === 0) continue;
    const res = await api.put(`/items/${items[item.id]}/dependencies`, { dependsOn: item.dependsOn.map((d: string) => items[d]) }, pm.token);
    if (res.status >= 300) throw new Error(`dependencies failed: ${JSON.stringify(res.body)}`);
  }
  const sprint = await api.post(`/projects/${projectId}/sprints`, { name: 'Sprint 1', capacity: fixture.capacity }, pm.token);

  const wallets = accounts(newProvider());
  await releaseWallets(wallets.slice(1, 6).map((w) => w.address));
  const members: World['members'] = {};
  const count = options.members ?? 5;
  for (let i = 0; i < count; i++) {
    const name = MEMBER_NAMES[i];
    const email = uniqueEmail(name);
    const joined = await inviteAndAccept(api, pm.token, projectId, name, email);
    const linked = await linkWallet(api, joined.token, wallets[i + 1]);
    if (linked.status >= 300) throw new Error(`wallet link failed: ${JSON.stringify(linked.body)}`);
    members[name] = { token: joined.token, email, userId: joined.user.id, wallet: wallets[i + 1] };
  }
  return { api, pm, projectId, sprintId: sprint.body.id, items, members, fixture, ballots };
}
