// Roles and per-project access: outsiders get 404, team members get 403 on manager-only actions.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, createProposal, makeApp, makeProjectWithTeam, proposalBody, request, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
afterAll(shutdown);

let world: Awaited<ReturnType<typeof makeProjectWithTeam>>;
let outsider: { token: string };
let proposalId: string;
let dependsPath: string;

beforeAll(async () => {
  await resetData();
  world = await makeProjectWithTeam(app, { members: 2, items: 3 });
  outsider = await signup(app, 'outsider@example.com');
  // The outsider has their own project, so "has a project" does not grant access to this one.
  await request(app).post('/api/projects').set(bearer(outsider.token)).send({ name: 'Other project' });
  const created = await createProposal(app, world.pm.token, world.projectId, proposalBody(world.sprintId, world.itemIds.slice(0, 2)));
  proposalId = created.body.id;
  dependsPath = `/api/items/${world.itemIds[0]}/dependencies`;
});

describe('outsiders (not in the project) get 404 everywhere', () => {
  it('on every read route', async () => {
    const p = world.projectId;
    const paths = [
      `/api/projects/${p}`, `/api/projects/${p}/members`, `/api/projects/${p}/items`, `/api/projects/${p}/sprints`,
      `/api/projects/${p}/proposals`, `/api/projects/${p}/history`, `/api/proposals/${proposalId}`, `/api/proposals/${proposalId}/decision`,
    ];
    for (const path of paths) {
      const res = await request(app).get(path).set(bearer(outsider.token));
      expect(res.status, path).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('on every write route', async () => {
    const p = world.projectId;
    const calls = [
      request(app).post(`/api/projects/${p}/items`).send({ title: 'x', storyPoints: 1 }),
      request(app).patch(`/api/items/${world.itemIds[0]}`).send({ title: 'x' }),
      request(app).delete(`/api/items/${world.itemIds[0]}`),
      request(app).put(dependsPath).send({ dependsOn: [] }),
      request(app).post(`/api/projects/${p}/sprints`).send({ name: 'x', capacity: 5 }),
      request(app).patch(`/api/sprints/${world.sprintId}`).send({ capacity: 5 }),
      request(app).post(`/api/projects/${p}/proposals`).send(proposalBody(world.sprintId, world.itemIds)),
      request(app).post(`/api/proposals/${proposalId}/sync`).send({}),
    ];
    for (const call of calls) {
      const res = await call.set(bearer(outsider.token));
      expect(res.status, `${res.request.method} ${res.request.url}`).toBe(404);
    }
  });

  it('the project does not show up in the outsider\'s own lists', async () => {
    const me = await request(app).get('/api/me').set(bearer(outsider.token));
    expect(me.body.projects.map((x: any) => x.name)).toEqual(['Other project']);
  });

  it('unknown or malformed ids also give 404', async () => {
    expect((await request(app).get('/api/projects/not-a-uuid').set(bearer(world.pm.token))).status).toBe(404);
    expect((await request(app).get('/api/projects/00000000-0000-4000-8000-000000000000').set(bearer(world.pm.token))).status).toBe(404);
  });
});

describe('team members can read but not manage', () => {
  it('can read the project data', async () => {
    const t = world.members[0].token;
    for (const path of [`/api/projects/${world.projectId}`, `/api/projects/${world.projectId}/members`, `/api/projects/${world.projectId}/items`,
      `/api/projects/${world.projectId}/sprints`, `/api/projects/${world.projectId}/proposals`, `/api/proposals/${proposalId}`]) {
      expect((await request(app).get(path).set(bearer(t))).status, path).toBe(200);
    }
  });

  it('get 403 on every manager-only action', async () => {
    const p = world.projectId;
    const calls = [
      request(app).post(`/api/projects/${p}/items`).send({ title: 'x', storyPoints: 1 }),
      request(app).patch(`/api/items/${world.itemIds[0]}`).send({ title: 'x' }),
      request(app).delete(`/api/items/${world.itemIds[0]}`),
      request(app).put(dependsPath).send({ dependsOn: [] }),
      request(app).post(`/api/projects/${p}/sprints`).send({ name: 'x', capacity: 5 }),
      request(app).patch(`/api/sprints/${world.sprintId}`).send({ capacity: 5 }),
      request(app).post(`/api/projects/${p}/proposals`).send(proposalBody(world.sprintId, world.itemIds)),
      request(app).post(`/api/projects/${p}/invitations`).send({ name: 'x', email: 'x@example.com' }),
    ];
    for (const call of calls) {
      const res = await call.set(bearer(world.members[0].token));
      expect(res.status, `${res.request.method} ${res.request.url}`).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('any member can sync (it only reads the chain)', async () => {
    const res = await request(app).post(`/api/proposals/${proposalId}/sync`).set(bearer(world.members[1].token)).send({});
    expect(res.status).toBe(200);
  });
});

describe('every project route needs a login', () => {
  it('returns 401 without a token', async () => {
    for (const path of ['/api/projects', `/api/projects/${world.projectId}/items`, `/api/proposals/${proposalId}`, '/api/me']) {
      expect((await request(app).get(path)).status, path).toBe(401);
    }
  });
});
