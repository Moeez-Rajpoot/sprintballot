import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FakeChain } from './helpers/fakeChain';
import {
  addItem, bearer, createProject, createProposal, makeApp, makeProjectWithTeam, proposalBody, request, resetData, shutdown, signup,
} from './helpers/world';

const chain = new FakeChain();
const app = makeApp(chain);
beforeEach(resetData);
afterAll(shutdown);

async function pmWithProject() {
  const pm = await signup(app, 'pm@example.com');
  const projectId = await createProject(app, pm.token);
  return { pm, projectId };
}
const setDeps = (token: string, itemId: string, dependsOn: string[]) =>
  request(app).put(`/api/items/${itemId}/dependencies`).set(bearer(token)).send({ dependsOn });

describe('backlog items', () => {
  it('creates and lists items with the documented JSON shape', async () => {
    const { pm, projectId } = await pmWithProject();
    const res = await request(app).post(`/api/projects/${projectId}/items`).set(bearer(pm.token)).send({ title: ' Login ', storyPoints: 5 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String), projectId, title: 'Login', description: '', storyPoints: 5, dependsOn: [], createdAt: expect.any(String),
    });
    const list = await request(app).get(`/api/projects/${projectId}/items`).set(bearer(pm.token));
    expect(list.body).toHaveLength(1);
  });

  it('validates story points (integer 1..100), title and description', async () => {
    const { pm, projectId } = await pmWithProject();
    for (const body of [{ title: 'x', storyPoints: 0 }, { title: 'x', storyPoints: 101 }, { title: 'x', storyPoints: 2.5 }, { title: 'x', storyPoints: '3' },
      { title: '', storyPoints: 3 }, { storyPoints: 3 }, { title: 'x' }]) {
      const res = await request(app).post(`/api/projects/${projectId}/items`).set(bearer(pm.token)).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await request(app).post(`/api/projects/${projectId}/items`).set(bearer(pm.token)).send({ title: 'x', storyPoints: 1 })).status).toBe(201);
    expect((await request(app).post(`/api/projects/${projectId}/items`).set(bearer(pm.token)).send({ title: 'x', storyPoints: 100 })).status).toBe(201);
  });

  it('updates an item with PATCH and rejects an empty change', async () => {
    const { pm, projectId } = await pmWithProject();
    const id = await addItem(app, pm.token, projectId, 'Old', 3);
    const res = await request(app).patch(`/api/items/${id}`).set(bearer(pm.token)).send({ title: 'New', storyPoints: 8 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: 'New', storyPoints: 8 });
    expect((await request(app).patch(`/api/items/${id}`).set(bearer(pm.token)).send({})).status).toBe(400);
  });

  it('deletes an item and removes it from other items\' dependencies', async () => {
    const { pm, projectId } = await pmWithProject();
    const a = await addItem(app, pm.token, projectId, 'A');
    const b = await addItem(app, pm.token, projectId, 'B');
    await setDeps(pm.token, b, [a]);
    expect((await request(app).delete(`/api/items/${a}`).set(bearer(pm.token))).status).toBe(204);
    const list = await request(app).get(`/api/projects/${projectId}/items`).set(bearer(pm.token));
    expect(list.body).toHaveLength(1);
    expect(list.body[0].dependsOn).toEqual([]);
  });
});

describe('dependencies', () => {
  it('sets dependencies and returns them as ids', async () => {
    const { pm, projectId } = await pmWithProject();
    const a = await addItem(app, pm.token, projectId, 'A');
    const b = await addItem(app, pm.token, projectId, 'B');
    const c = await addItem(app, pm.token, projectId, 'C');
    const res = await setDeps(pm.token, c, [a, b, a]); // duplicate ignored
    expect(res.status).toBe(200);
    expect(res.body.dependsOn).toEqual([a, b]);
    expect((await setDeps(pm.token, c, [])).body.dependsOn).toEqual([]);
  });

  it('rejects a self-dependency', async () => {
    const { pm, projectId } = await pmWithProject();
    const a = await addItem(app, pm.token, projectId, 'A');
    const res = await setDeps(pm.token, a, [a]);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SELF_DEPENDENCY');
  });

  it('rejects a direct and an indirect cycle', async () => {
    const { pm, projectId } = await pmWithProject();
    const a = await addItem(app, pm.token, projectId, 'A');
    const b = await addItem(app, pm.token, projectId, 'B');
    const c = await addItem(app, pm.token, projectId, 'C');
    expect((await setDeps(pm.token, b, [a])).status).toBe(200);
    const direct = await setDeps(pm.token, a, [b]);
    expect(direct.status).toBe(400);
    expect(direct.body.error.code).toBe('DEPENDENCY_CYCLE');
    expect((await setDeps(pm.token, c, [b])).status).toBe(200);
    const indirect = await setDeps(pm.token, a, [c]); // a -> c -> b -> a
    expect(indirect.status).toBe(400);
    expect(indirect.body.error.code).toBe('DEPENDENCY_CYCLE');
    // The rejected change was not saved.
    const list = await request(app).get(`/api/projects/${projectId}/items`).set(bearer(pm.token));
    expect(list.body.find((i: any) => i.id === a).dependsOn).toEqual([]);
  });

  it('rejects an item from another project or an unknown id', async () => {
    const { pm, projectId } = await pmWithProject();
    const otherProject = await createProject(app, pm.token, 'Other');
    const mine = await addItem(app, pm.token, projectId, 'A');
    const theirs = await addItem(app, pm.token, otherProject, 'B');
    const res = await setDeps(pm.token, mine, [theirs]);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_DEPENDENCY');
    expect((await setDeps(pm.token, mine, ['00000000-0000-4000-8000-000000000000'])).status).toBe(400);
    expect((await setDeps(pm.token, mine, ['not-a-uuid'])).status).toBe(400);
  });
});

describe('items used by proposals', () => {
  it('an item in a proposal that is only in the database can still be deleted (the draft is dropped)', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 3 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds.slice(0, 2)));
    expect(created.status).toBe(201);
    expect((await request(app).delete(`/api/items/${w.itemIds[0]}`).set(bearer(w.pm.token))).status).toBe(204);
    expect((await request(app).get(`/api/proposals/${created.body.id}`).set(bearer(w.pm.token))).status).toBe(404);
  });

  it('an item in a proposal that is on the chain cannot be deleted', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 3 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds.slice(0, 2)));
    const { txHash } = chain.createFrom(created.body);
    expect((await request(app).post(`/api/proposals/${created.body.id}/sync`).set(bearer(w.pm.token)).send({ txHash })).status).toBe(200);
    const res = await request(app).delete(`/api/items/${w.itemIds[0]}`).set(bearer(w.pm.token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ITEM_IN_USE');
    // An item that is not in the proposal can still be deleted.
    expect((await request(app).delete(`/api/items/${w.itemIds[2]}`).set(bearer(w.pm.token))).status).toBe(204);
  });
});

describe('sprints', () => {
  it('creates, lists and updates sprints', async () => {
    const { pm, projectId } = await pmWithProject();
    const created = await request(app).post(`/api/projects/${projectId}/sprints`).set(bearer(pm.token)).send({ name: 'Sprint 1', capacity: 20 });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(String), projectId, name: 'Sprint 1', capacity: 20 });
    const patched = await request(app).patch(`/api/sprints/${created.body.id}`).set(bearer(pm.token)).send({ capacity: 25 });
    expect(patched.body).toMatchObject({ name: 'Sprint 1', capacity: 25 });
    const list = await request(app).get(`/api/projects/${projectId}/sprints`).set(bearer(pm.token));
    expect(list.body).toHaveLength(1);
  });

  it('validates capacity', async () => {
    const { pm, projectId } = await pmWithProject();
    for (const capacity of [0, -1, 1.5, '20']) {
      expect((await request(app).post(`/api/projects/${projectId}/sprints`).set(bearer(pm.token)).send({ name: 'S', capacity })).status).toBe(400);
    }
  });
});
