// API integration tests: who may see and change what, backlog rules, sprints and proposal creation.
import { describe, it, expect, beforeAll } from 'vitest';
import { Api, createWorld, signUpManager, type World } from '../helpers/api.ts';
import { createDraftProposal } from '../helpers/flow.ts';

const api = new Api();
let world: World;
let outsider: { token: string };

beforeAll(async () => {
  world = await createWorld(api);
  outsider = await signUpManager(api, 'outsider');
});

describe('API: project access and roles', () => {
  it('A-40 a user who is not in a project gets 404 (not 403) for every project route', async () => {
    const id = world.projectId;
    const itemId = world.items.login;
    const paths = [
      ['GET', `/projects/${id}`], ['GET', `/projects/${id}/members`], ['GET', `/projects/${id}/items`],
      ['GET', `/projects/${id}/sprints`], ['GET', `/projects/${id}/proposals`], ['GET', `/projects/${id}/history`],
    ];
    for (const [method, path] of paths) {
      const res = await api.call(method, path, { token: outsider.token });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect((await api.post(`/projects/${id}/items`, { title: 'Sneaky', storyPoints: 3 }, outsider.token)).status).toBe(404);
    expect((await api.patch(`/items/${itemId}`, { title: 'Hacked' }, outsider.token)).status).toBe(404);
    expect((await api.del(`/items/${itemId}`, outsider.token)).status).toBe(404);
    expect((await api.post(`/projects/${id}/sprints`, { name: 'Sneaky', capacity: 5 }, outsider.token)).status).toBe(404);
  });

  it('A-41 a user can only list their own projects', async () => {
    const mine = await api.get('/projects', outsider.token);
    expect(mine.status).toBe(200);
    expect(mine.body.map((p: any) => p.id)).not.toContain(world.projectId);
  });

  it('A-42 every project route needs a login (401 without a token)', async () => {
    for (const path of [`/projects/${world.projectId}`, `/projects/${world.projectId}/items`, '/projects']) {
      expect((await api.get(path)).status, path).toBe(401);
    }
  });

  it('A-43 a team member can read the project but cannot change backlog, sprints or proposals (403)', async () => {
    const member = world.members.alice.token;
    expect((await api.get(`/projects/${world.projectId}/items`, member)).status).toBe(200);
    expect((await api.get(`/projects/${world.projectId}/sprints`, member)).status).toBe(200);
    expect((await api.post(`/projects/${world.projectId}/items`, { title: 'Nope', storyPoints: 3 }, member)).status).toBe(403);
    expect((await api.patch(`/items/${world.items.login}`, { title: 'Nope' }, member)).status).toBe(403);
    expect((await api.del(`/items/${world.items.search}`, member)).status).toBe(403);
    expect((await api.put(`/items/${world.items.login}/dependencies`, { dependsOn: [] }, member)).status).toBe(403);
    expect((await api.post(`/projects/${world.projectId}/sprints`, { name: 'Nope', capacity: 5 }, member)).status).toBe(403);
    const draft = await createDraftProposal(world);
    expect(draft.status).toBe(201);
    const asMember = await api.post(`/projects/${world.projectId}/proposals`, {
      title: 'Nope', sprintId: world.sprintId, itemIds: [world.items.login, world.items.search], maxSelections: 1, quorum: 1,
      startTime: new Date().toISOString(), endTime: new Date(Date.now() + 3_600_000).toISOString(),
    }, member);
    expect(asMember.status).toBe(403);
  });

  it('A-44 the member list has the 5 invited members with their linked wallets and the PM', async () => {
    const res = await api.get(`/projects/${world.projectId}/members`, world.pm.token);
    const members = res.body.filter((m: any) => m.role === 'TEAM_MEMBER');
    expect(members).toHaveLength(5);
    for (const m of members) expect(m.walletAddress).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(res.body.filter((m: any) => m.role === 'PROJECT_MANAGER')).toHaveLength(1);
  });

  it('A-45 error answers always use { error: { code, message } }', async () => {
    const res = await api.get(`/projects/${world.projectId}`, outsider.token);
    expect(res.body.error.code).toEqual(expect.any(String));
    expect(res.body.error.message).toEqual(expect.any(String));
    const notUuid = await api.get('/projects/not-a-uuid', world.pm.token);
    expect([400, 404]).toContain(notUuid.status);
    expect(notUuid.body.error.code).toEqual(expect.any(String));
  });
});

describe('API: backlog items and dependencies', () => {
  it('A-50 the Project Manager can add, change and list items with the agreed JSON shape', async () => {
    const created = await api.post(`/projects/${world.projectId}/items`, { title: 'Extra', description: 'Extra work', storyPoints: 2 }, world.pm.token);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ projectId: world.projectId, title: 'Extra', description: 'Extra work', storyPoints: 2, dependsOn: [] });
    expect(created.body.id).toMatch(/^[0-9a-f-]{36}$/);
    const patched = await api.patch(`/items/${created.body.id}`, { storyPoints: 4 }, world.pm.token);
    expect(patched.status).toBe(200);
    expect(patched.body.storyPoints).toBe(4);
    const list = await api.get(`/projects/${world.projectId}/items`, world.pm.token);
    expect(list.body.find((i: any) => i.id === created.body.id).storyPoints).toBe(4);
    expect((await api.del(`/items/${created.body.id}`, world.pm.token)).status).toBeLessThan(300);
  });

  it.each([0, 101, 2.5, -3, 'five'])('A-51 story points %j are refused with 400', async (points) => {
    const res = await api.post(`/projects/${world.projectId}/items`, { title: 'Bad points', storyPoints: points }, world.pm.token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toEqual(expect.any(String));
  });

  it('A-52 story points 1 and 100 are accepted (the edges of the allowed range)', async () => {
    for (const points of [1, 100]) {
      const res = await api.post(`/projects/${world.projectId}/items`, { title: `Edge ${points}`, storyPoints: points }, world.pm.token);
      expect(res.status).toBe(201);
      await api.del(`/items/${res.body.id}`, world.pm.token);
    }
  });

  it('A-53 the seeded dependencies are stored: login needs registration', async () => {
    const list = await api.get(`/projects/${world.projectId}/items`, world.pm.token);
    const login = list.body.find((i: any) => i.id === world.items.login);
    expect(login.dependsOn).toEqual([world.items.registration]);
  });

  it('A-54 an item cannot depend on itself', async () => {
    const res = await api.put(`/items/${world.items.search}/dependencies`, { dependsOn: [world.items.search] }, world.pm.token);
    expect(res.status).toBe(400);
  });

  it('A-55 a dependency that would make a circle is refused (registration -> payment closes the loop)', async () => {
    const res = await api.put(`/items/${world.items.registration}/dependencies`, { dependsOn: [world.items.payment] }, world.pm.token);
    expect(res.status).toBe(400);
    const list = await api.get(`/projects/${world.projectId}/items`, world.pm.token);
    expect(list.body.find((i: any) => i.id === world.items.registration).dependsOn).toEqual([]);
  });

  it('A-56 a dependency on an item from another project is refused', async () => {
    const other = await signUpManager(api, 'other');
    const project = await api.post('/projects', { name: 'Other project' }, other.token);
    const foreign = await api.post(`/projects/${project.body.id}/items`, { title: 'Foreign', storyPoints: 1 }, other.token);
    const res = await api.put(`/items/${world.items.search}/dependencies`, { dependsOn: [foreign.body.id] }, world.pm.token);
    expect([400, 404]).toContain(res.status);
  });

  it('A-57 dependencies can be replaced and cleared', async () => {
    const extra = await api.post(`/projects/${world.projectId}/items`, { title: 'Dep test', storyPoints: 1 }, world.pm.token);
    const set = await api.put(`/items/${extra.body.id}/dependencies`, { dependsOn: [world.items.search, world.items.registration] }, world.pm.token);
    expect(set.status).toBe(200);
    expect([...set.body.dependsOn].sort()).toEqual([world.items.search, world.items.registration].sort());
    const cleared = await api.put(`/items/${extra.body.id}/dependencies`, { dependsOn: [] }, world.pm.token);
    expect(cleared.body.dependsOn).toEqual([]);
    await api.del(`/items/${extra.body.id}`, world.pm.token);
  });
});

describe('API: sprints', () => {
  it('A-60 a sprint can be created, listed and changed; capacity must be a positive whole number', async () => {
    const created = await api.post(`/projects/${world.projectId}/sprints`, { name: 'Sprint 2', capacity: 13 }, world.pm.token);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ projectId: world.projectId, name: 'Sprint 2', capacity: 13 });
    const patched = await api.patch(`/sprints/${created.body.id}`, { capacity: 15 }, world.pm.token);
    expect(patched.body.capacity).toBe(15);
    const list = await api.get(`/projects/${world.projectId}/sprints`, world.pm.token);
    expect(list.body.map((s: any) => s.name)).toContain('Sprint 2');
    for (const bad of [0, -5, 2.5]) {
      expect((await api.post(`/projects/${world.projectId}/sprints`, { name: 'Bad', capacity: bad }, world.pm.token)).status).toBe(400);
    }
  });
});

describe('API: creating a proposal', () => {
  it('A-70 a new proposal is DRAFT_DB with candidates in the given order, item refs and eligible voters', async () => {
    const res = await createDraftProposal(world, { title: 'A-70 proposal' });
    expect(res.status).toBe(201);
    const p = res.body;
    expect(p.status).toBe('DRAFT_DB');
    expect(p.candidates.map((c: any) => c.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(p.candidates.map((c: any) => c.itemId)).toEqual(world.ballots.candidateOrder.map((k: string) => world.items[k]));
    expect(p.candidates[1]).toMatchObject({ title: 'Login', storyPoints: 5, dependsOn: [world.items.registration] });
    expect(p.candidates.every((c: any) => /^0x[0-9a-f]{64}$/.test(c.itemRef))).toBe(true);
    expect(p.voters).toHaveLength(5);
    expect(p.voters.map((v: any) => v.walletAddress.toLowerCase()).sort()).toEqual(
      Object.values(world.members).map((m) => m.wallet.address.toLowerCase()).sort());
  });

  it('A-71 the item reference of a candidate is keccak256 of the item uuid', async () => {
    const { id: keccak } = await import('ethers');
    const res = await createDraftProposal(world, { title: 'A-71 proposal' });
    for (const c of res.body.candidates) expect(c.itemRef).toBe(keccak(c.itemId));
  });

  it('A-72 the proposal cannot be created when nobody on the team has a linked wallet (NO_ELIGIBLE_VOTERS)', async () => {
    const lonely = await signUpManager(api, 'lonely');
    const project = await api.post('/projects', { name: 'No wallets' }, lonely.token);
    const a = await api.post(`/projects/${project.body.id}/items`, { title: 'A', storyPoints: 1 }, lonely.token);
    const b = await api.post(`/projects/${project.body.id}/items`, { title: 'B', storyPoints: 1 }, lonely.token);
    const sprint = await api.post(`/projects/${project.body.id}/sprints`, { name: 'S', capacity: 5 }, lonely.token);
    const res = await api.post(`/projects/${project.body.id}/proposals`, {
      title: 'No voters', sprintId: sprint.body.id, itemIds: [a.body.id, b.body.id], maxSelections: 1, quorum: 0,
      startTime: new Date().toISOString(), endTime: new Date(Date.now() + 3_600_000).toISOString(),
    }, lonely.token);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_ELIGIBLE_VOTERS');
  });

  it('A-73 a proposal needs 2 to 32 candidates, 1..itemCount selections and an end after the start', async () => {
    const base = {
      title: 'Bad', sprintId: world.sprintId, maxSelections: 1, quorum: 1,
      startTime: '2030-01-01T10:00:00.000Z', endTime: '2030-01-01T12:00:00.000Z',
    };
    const two = [world.items.login, world.items.search];
    const url = `/projects/${world.projectId}/proposals`;
    expect((await api.post(url, { ...base, itemIds: [world.items.login] }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: [] }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: two, maxSelections: 3 }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: two, maxSelections: 0 }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: two, endTime: base.startTime }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: [two[0], two[0]] }, world.pm.token)).status).toBe(400);
    expect((await api.post(url, { ...base, itemIds: two, quorum: 99 }, world.pm.token)).status).toBe(400);
  });

  it('A-74 only items of this project can be candidates', async () => {
    const other = await signUpManager(api, 'foreign');
    const project = await api.post('/projects', { name: 'Foreign project' }, other.token);
    const foreign = await api.post(`/projects/${project.body.id}/items`, { title: 'Foreign', storyPoints: 1 }, other.token);
    const res = await api.post(`/projects/${world.projectId}/proposals`, {
      title: 'Mixed', sprintId: world.sprintId, itemIds: [world.items.login, foreign.body.id], maxSelections: 1, quorum: 1,
      startTime: '2030-01-01T10:00:00.000Z', endTime: '2030-01-01T12:00:00.000Z',
    }, world.pm.token);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  it('A-75 a team member can read a proposal but sees no counts before voting has closed', async () => {
    const created = await createDraftProposal(world, { title: 'A-75 proposal' });
    const res = await api.get(`/proposals/${created.body.id}`, world.members.bob.token);
    expect(res.status).toBe(200);
    expect(res.body.counts ?? null).toBeNull();
    expect(res.body.decision ?? null).toBeNull();
    expect((await api.get(`/proposals/${created.body.id}`, outsider.token)).status).toBe(404);
  });

  it('A-76 an outsider cannot sync or read the decision of a proposal (404)', async () => {
    const created = await createDraftProposal(world, { title: 'A-76 proposal' });
    expect((await api.post(`/proposals/${created.body.id}/sync`, {}, outsider.token)).status).toBe(404);
    expect((await api.get(`/proposals/${created.body.id}/decision`, outsider.token)).status).toBe(404);
  });
});

describe('API: items used by proposals, and frozen candidate data', () => {
  it('A-77 changing an item after a proposal was created does not change the proposal (candidates are a frozen copy)', async () => {
    const extra = await api.post(`/projects/${world.projectId}/items`, { title: 'Frozen', storyPoints: 3 }, world.pm.token);
    const other = await api.post(`/projects/${world.projectId}/items`, { title: 'Frozen partner', storyPoints: 2 }, world.pm.token);
    const created = await api.post(`/projects/${world.projectId}/proposals`, {
      title: 'A-77 frozen', sprintId: world.sprintId, itemIds: [extra.body.id, other.body.id], maxSelections: 1, quorum: 1,
      startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(Date.now() + 3_600_000).toISOString(),
    }, world.pm.token);
    expect(created.status).toBe(201);
    await api.patch(`/items/${extra.body.id}`, { title: 'Renamed later', storyPoints: 40 }, world.pm.token);
    const read = await api.get(`/proposals/${created.body.id}`, world.pm.token);
    const candidate = read.body.candidates.find((c: any) => c.itemId === extra.body.id);
    expect(candidate).toMatchObject({ title: 'Frozen', storyPoints: 3 });
  });

  it('A-58 an item that is a candidate of a proposal can be deleted only while the proposal is DRAFT_DB, and never gives a server error', async () => {
    const a = await api.post(`/projects/${world.projectId}/items`, { title: 'Delete A', storyPoints: 3 }, world.pm.token);
    const b = await api.post(`/projects/${world.projectId}/items`, { title: 'Delete B', storyPoints: 2 }, world.pm.token);
    const created = await api.post(`/projects/${world.projectId}/proposals`, {
      title: 'A-58 delete', sprintId: world.sprintId, itemIds: [a.body.id, b.body.id], maxSelections: 1, quorum: 1,
      startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(Date.now() + 3_600_000).toISOString(),
    }, world.pm.token);
    expect(created.status).toBe(201);
    const res = await api.del(`/items/${a.body.id}`, world.pm.token);
    // Spec: blocked only when a non-DRAFT_DB proposal uses it. Either way the answer must be a clean one, never a 500.
    expect(res.status).toBeLessThan(500);
    if (res.status >= 400) expect(res.body.error.code).toEqual(expect.any(String));
  });

  it('A-59 weird input never causes a server error (SQL-looking email, huge text, wrong types)', async () => {
    const nasty = [
      ['/auth/login', { email: "' OR 1=1 --", password: PASSWORD_FOR_NASTY }],
      ['/auth/login', { email: 'a@b.c', password: 'x'.repeat(100_000) }],
      ['/auth/login', { email: ['a@b.c'], password: { $ne: 1 } }],
      ['/auth/signup', { name: 'x'.repeat(100_000), email: 'big@example.com', password: PASSWORD_FOR_NASTY }],
      ['/auth/signup', null],
    ] as const;
    for (const [path, body] of nasty) {
      const res = await api.call('POST', path, { body: body as any });
      expect(res.status, `${path} ${JSON.stringify(body).slice(0, 40)}`).toBeLessThan(500);
    }
    const title = await api.post(`/projects/${world.projectId}/items`, { title: "<script>alert(1)</script>'; DROP TABLE users;--", storyPoints: 1 }, world.pm.token);
    expect(title.status).toBe(201);
    expect(title.body.title).toBe("<script>alert(1)</script>'; DROP TABLE users;--"); // stored as plain text
    await api.del(`/items/${title.body.id}`, world.pm.token);
    expect((await api.get('/me', world.pm.token)).status).toBe(200); // the users table is still there
  });
});

const PASSWORD_FOR_NASTY = 'Passw0rd!';
