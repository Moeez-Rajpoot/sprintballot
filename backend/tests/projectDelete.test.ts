// Deleting a project: allowed for the Project Manager while nothing is on the blockchain, and it removes all the project's data.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { FakeChain } from './helpers/fakeChain';
import { bearer, createProposal, makeApp, makeProjectWithTeam, proposalBody, request, resetData, shutdown, signup } from './helpers/world';

const chain = new FakeChain();
const app = makeApp(chain);
beforeEach(async () => {
  await resetData();
  chain.redeploy('0x5FbDB2315678afecb367f032d93F642f64180aa3');
});
afterAll(shutdown);

const del = (token: string, projectId: string) => request(app).delete(`/api/projects/${projectId}`).set(bearer(token));
const count = async (sql: string, params: unknown[]) => (await getPool().query(sql, params)).rows[0].n as number;
type World = Awaited<ReturnType<typeof makeProjectWithTeam>>;

// Puts a proposal of the project on the fake chain and links it with a sync, like the front end does.
async function putOnChain(w: World) {
  const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { maxSelections: 2, quorum: 1 }));
  expect(created.status).toBe(201);
  const { txHash } = chain.createFrom(created.body);
  const synced = await request(app).post(`/api/proposals/${created.body.id}/sync`).set(bearer(w.pm.token)).send({ txHash });
  expect(synced.status).toBe(200);
  return created.body.id as string;
}

describe('deleting a project', () => {
  it('removes a project that is only in the database, with everything that belongs to it', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const other = await makeProjectWithTeam(app, { members: 1, items: 2 });
    await request(app).put(`/api/items/${w.itemIds[1]}/dependencies`).set(bearer(w.pm.token)).send({ dependsOn: [w.itemIds[0]] });
    const draft = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds));
    expect(draft.body.status).toBe('DRAFT_DB');
    await request(app).post(`/api/projects/${w.projectId}/invitations`).set(bearer(w.pm.token)).send({ name: 'Pending', email: 'pending@example.com' });

    const res = await del(w.pm.token, w.projectId);
    expect(res.status).toBe(204);

    expect((await request(app).get(`/api/projects/${w.projectId}`).set(bearer(w.pm.token))).status).toBe(404);
    const gone: [string, string, unknown[]][] = [
      ['members', 'SELECT count(*)::int AS n FROM project_members WHERE project_id = $1', [w.projectId]],
      ['items', 'SELECT count(*)::int AS n FROM backlog_items WHERE project_id = $1', [w.projectId]],
      ['dependencies', 'SELECT count(*)::int AS n FROM item_dependencies WHERE item_id = ANY($1::uuid[])', [w.itemIds]],
      ['sprints', 'SELECT count(*)::int AS n FROM sprints WHERE project_id = $1', [w.projectId]],
      ['proposals', 'SELECT count(*)::int AS n FROM proposals WHERE project_id = $1', [w.projectId]],
      ['candidates', 'SELECT count(*)::int AS n FROM proposal_candidates WHERE proposal_id = $1', [draft.body.id]],
      ['voters', 'SELECT count(*)::int AS n FROM proposal_voters WHERE proposal_id = $1', [draft.body.id]],
      ['invitations', 'SELECT count(*)::int AS n FROM invitations WHERE project_id = $1', [w.projectId]],
    ];
    for (const [what, sql, params] of gone) expect(await count(sql, params), what).toBe(0);

    // Other projects and the user accounts are not touched.
    expect(await count('SELECT count(*)::int AS n FROM projects WHERE id = $1', [other.projectId])).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM backlog_items WHERE project_id = $1', [other.projectId])).toBe(2);
    expect(await count('SELECT count(*)::int AS n FROM users WHERE id = $1', [w.members[0].userId])).toBe(1);
    expect((await request(app).get(`/api/projects/${other.projectId}`).set(bearer(other.pm.token))).status).toBe(200);
  });

  it('refuses a project that has a proposal on the blockchain and keeps all of its data', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const proposalId = await putOnChain(w);

    const res = await del(w.pm.token, w.projectId);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROJECT_ON_CHAIN');
    expect(res.body.error.message).toContain('blockchain');

    expect((await request(app).get(`/api/projects/${w.projectId}`).set(bearer(w.pm.token))).status).toBe(200);
    expect(await count('SELECT count(*)::int AS n FROM proposals WHERE id = $1', [proposalId])).toBe(1);
    expect(await count('SELECT count(*)::int AS n FROM backlog_items WHERE project_id = $1', [w.projectId])).toBe(3);
  });

  it('refuses when only one of several proposals is on the blockchain', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const draft = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds)); // stays a draft
    await putOnChain(w);
    expect((await del(w.pm.token, w.projectId)).status).toBe(409);
    // A refused delete changes nothing: the draft proposal is still there too.
    expect(await count('SELECT count(*)::int AS n FROM proposals WHERE id = $1', [draft.body.id])).toBe(1);
  });

  it('tells the project list whether a project has proposals on the blockchain', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const list = async () => (await request(app).get('/api/projects').set(bearer(w.pm.token))).body;
    expect(await list()).toEqual([expect.objectContaining({ id: w.projectId, role: 'PROJECT_MANAGER', hasChainProposals: false })]);
    await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds));
    expect((await list())[0].hasChainProposals).toBe(false); // a draft is not on the chain
    await putOnChain(w);
    expect((await list())[0].hasChainProposals).toBe(true);
  });

  it('is only for the Project Manager: a team member gets 403, an outsider 404, no token 401', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const outsider = await signup(app, 'outsider@example.com');
    expect((await del(w.members[0].token, w.projectId)).status).toBe(403);
    expect((await del(outsider.token, w.projectId)).status).toBe(404);
    expect((await request(app).delete(`/api/projects/${w.projectId}`)).status).toBe(401);
    expect(await count('SELECT count(*)::int AS n FROM projects WHERE id = $1', [w.projectId])).toBe(1);
  });

  it('answers 404 for a project that does not exist or an id that is not valid', async () => {
    const pm = await signup(app, 'pm-x@example.com');
    expect((await del(pm.token, '00000000-0000-4000-8000-000000000001')).status).toBe(404);
    expect((await del(pm.token, 'not-a-uuid')).status).toBe(404);
  });
});
