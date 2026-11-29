// The sync endpoint, tested with the in-memory fake chain.
import { Wallet } from 'ethers';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { seed } from '../src/seed';
import { FakeChain } from './helpers/fakeChain';
import { bearer, createProposal, linkWallet, login, makeApp, makeProjectWithTeam, proposalBody, request, resetData, shutdown } from './helpers/world';

const chain = new FakeChain();
const app = makeApp(chain);
const CONTRACT_A = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const CONTRACT_B = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
beforeEach(async () => {
  await resetData();
  chain.redeploy(CONTRACT_A);
});
afterAll(shutdown);

const sync = (token: string, proposalId: string, body: object = {}) =>
  request(app).post(`/api/proposals/${proposalId}/sync`).set(bearer(token)).send(body);
const get = (token: string, proposalId: string) => request(app).get(`/api/proposals/${proposalId}`).set(bearer(token));

// Creates a proposal in the API and on the fake chain, then links them with a sync.
async function proposalOnChain(w: Awaited<ReturnType<typeof makeProjectWithTeam>>, extra: Record<string, unknown> = {}) {
  const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { maxSelections: 2, quorum: 2, ...extra }));
  expect(created.status).toBe(201);
  const { id, txHash } = chain.createFrom(created.body);
  const synced = await sync(w.pm.token, created.body.id, { txHash });
  expect(synced.status).toBe(200);
  return { apiId: created.body.id as string, id, txHash, synced: synced.body };
}

describe('linking and reading', () => {
  it('without a txHash an uncreated proposal stays DRAFT_DB', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds));
    const res = await sync(w.pm.token, created.body.id);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DRAFT_DB');
    expect(res.body.onchainId).toBeNull();
  });

  it('with the create transaction it saves the on-chain id and tx hash and shows DRAFT', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const { id, txHash, synced } = await proposalOnChain(w);
    expect(synced).toMatchObject({ status: 'DRAFT', onchainId: id, createTxHash: txHash, ballots: 0, counts: null, contractAddress: CONTRACT_A });
  });

  it('is idempotent: syncing twice (also with the same txHash) changes nothing', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const { apiId, txHash, synced } = await proposalOnChain(w);
    const again = await sync(w.pm.token, apiId, { txHash });
    const third = await sync(w.members[0].token, apiId);
    expect(again.body).toEqual(synced);
    expect(third.body).toEqual(synced);
  });

  it('follows the chain state: OPEN, votes (hasVoted, ballots), counts hidden until CLOSED', async () => {
    const w = await makeProjectWithTeam(app, { members: 3, items: 3 });
    const { apiId, id } = await proposalOnChain(w, { quorum: 2 });
    chain.open(id);
    expect((await sync(w.pm.token, apiId)).body.status).toBe('OPEN');

    chain.vote(id, w.members[0].wallet!.address, [0, 1]);
    chain.vote(id, w.members[2].wallet!.address, [1]);
    const open = await sync(w.members[1].token, apiId);
    expect(open.body.status).toBe('OPEN');
    expect(open.body.ballots).toBe(2);
    expect(open.body.counts).toBeNull(); // hidden while voting
    expect(open.body.candidates.every((c: any) => c.votes === null)).toBe(true);
    const voted = Object.fromEntries(open.body.voters.map((v: any) => [v.userId, v.hasVoted]));
    expect(voted).toEqual({ [w.members[0].userId]: true, [w.members[1].userId]: false, [w.members[2].userId]: true });
    // Reading it again with GET also hides the counts.
    expect((await get(w.pm.token, apiId)).body.counts).toBeNull();

    chain.close(id);
    const closed = await sync(w.pm.token, apiId);
    expect(closed.body.status).toBe('CLOSED');
    expect(closed.body.counts).toEqual([1, 2, 0]);
    expect(closed.body.candidates.map((c: any) => c.votes)).toEqual([1, 2, 0]);
  });

  it('a failed quorum ends as FAILED with counts visible and no decision', async () => {
    const w = await makeProjectWithTeam(app, { members: 3 });
    const { apiId, id } = await proposalOnChain(w, { quorum: 3 });
    chain.open(id);
    chain.vote(id, w.members[0].wallet!.address, [0]);
    chain.close(id);
    chain.markFailed(id);
    const res = await sync(w.pm.token, apiId);
    expect(res.body).toMatchObject({ status: 'FAILED', ballots: 1, counts: [1, 0, 0], decision: null });
    expect((await request(app).get(`/api/proposals/${apiId}/decision`).set(bearer(w.pm.token))).status).toBe(404);
    expect((await request(app).get(`/api/projects/${w.projectId}/history`).set(bearer(w.pm.token))).body).toEqual([]);
  });
});

describe('the Project Manager as a voter', () => {
  it('a PM with a linked wallet is on the voter list, can vote on the chain and is counted', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const pmWallet = Wallet.createRandom();
    await linkWallet(app, w.pm.token, pmWallet);
    const { apiId, id } = await proposalOnChain(w, { quorum: 2 });
    chain.open(id);
    chain.vote(id, pmWallet.address, [0, 2]);
    chain.vote(id, w.members[0].wallet!.address, [2]);

    const open = await sync(w.members[1].token, apiId);
    expect(open.body.voters).toHaveLength(3);
    expect(open.body.ballots).toBe(2);
    const voted = Object.fromEntries(open.body.voters.map((v: any) => [v.userId, v.hasVoted]));
    expect(voted).toEqual({ [w.pm.userId]: true, [w.members[0].userId]: true, [w.members[1].userId]: false });

    chain.close(id);
    expect((await sync(w.pm.token, apiId)).body.counts).toEqual([1, 0, 2]);
  });
});

describe('safety checks', () => {
  it('rejects an unknown transaction hash and a transaction that is not a create', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds));
    const unknown = await sync(w.pm.token, created.body.id, { txHash: '0x' + '12'.repeat(32) });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('TX_NOT_FOUND');
    const other = await sync(w.pm.token, created.body.id, { txHash: chain.addUnrelatedTx() });
    expect(other.body.error.code).toBe('NOT_A_CREATE_TRANSACTION');
    expect((await sync(w.pm.token, created.body.id, { txHash: 'not-a-hash' })).status).toBe(400);
  });

  it('rejects an on-chain proposal whose items, voters or rules differ from the database', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 1 }));
    const wrongQuorum = chain.createFrom(created.body, { quorum: 2 });
    const r1 = await sync(w.pm.token, created.body.id, { txHash: wrongQuorum.txHash });
    expect(r1.status).toBe(409);
    expect(r1.body.error.code).toBe('CHAIN_MISMATCH');
    const wrongVoters = chain.createFrom(created.body, { voters: [w.members[0].wallet!.address] });
    expect((await sync(w.pm.token, created.body.id, { txHash: wrongVoters.txHash })).body.error.code).toBe('CHAIN_MISMATCH');
    // Nothing was saved, so a correct transaction can still be linked afterwards.
    expect((await get(w.pm.token, created.body.id)).body.onchainId).toBeNull();
    const good = chain.createFrom(created.body);
    expect((await sync(w.pm.token, created.body.id, { txHash: good.txHash })).body.status).toBe('DRAFT');
  });

  it('does not let two proposals share one on-chain proposal', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const a = await proposalOnChain(w);
    const b = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 2 }));
    const res = await sync(w.pm.token, b.body.id, { txHash: a.txHash });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ONCHAIN_ID_TAKEN');
  });

  it('returns 502 CHAIN_UNAVAILABLE when the chain cannot be reached, and recovers afterwards', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const { apiId } = await proposalOnChain(w);
    chain.down = true;
    const res = await sync(w.pm.token, apiId);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('CHAIN_UNAVAILABLE');
    chain.down = false;
    expect((await sync(w.pm.token, apiId)).status).toBe(200);
  });

  it('returns 502 when the result does not match the hash stored on the chain', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const { apiId, id } = await proposalOnChain(w, { quorum: 1 });
    chain.open(id);
    chain.vote(id, w.members[0].wallet!.address, [0]);
    chain.close(id);
    chain.finalise(id);
    chain.corruptResultHash = true;
    const res = await sync(w.pm.token, apiId);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('CHAIN_RESULT_MISMATCH');
    expect((await get(w.pm.token, apiId)).body.decision).toBeNull();
  });
});

describe('the decision (E-Commerce example from the project flow)', () => {
  // Uses the seed script: PM, four team members with wallets, six items, dependencies and a 20-point sprint.
  it('is computed once when the chain says FINALISED, with the expected sprint', async () => {
    await seed();
    const pmToken = await login(app, 'moeez@example.com');
    const projects = (await request(app).get('/api/projects').set(bearer(pmToken))).body;
    const projectId = projects[0].id;
    const items = (await request(app).get(`/api/projects/${projectId}/items`).set(bearer(pmToken))).body;
    const sprintId = (await request(app).get(`/api/projects/${projectId}/sprints`).set(bearer(pmToken))).body[0].id;
    const byTitle = (t: string) => items.find((i: any) => i.title === t).id;
    // Candidate order = the order of the fixture file.
    const order = ['User Registration', 'Login', 'Product Search', 'Shopping Cart', 'Payment', 'Notifications'].map(byTitle);

    const created = await createProposal(app, pmToken, projectId, proposalBody(sprintId, order, { maxSelections: 3, quorum: 3 }));
    expect(created.status).toBe(201);
    expect(created.body.voters).toHaveLength(5); // the Project Manager and four team members
    const { id, txHash } = chain.createFrom(created.body);
    await sync(pmToken, created.body.id, { txHash });
    chain.open(id);

    // Votes: login 3, search 3, payment 3, cart 2, notifications 1, registration 0.
    // Candidate positions: 0 registration, 1 login, 2 search, 3 cart, 4 payment, 5 notifications.
    const [login_, search, cart, pay, notif] = [1, 2, 3, 4, 5];
    const wallets: Record<string, string> = Object.fromEntries(created.body.voters.map((v: any) => [v.name, v.walletAddress]));
    // The seed names the four team members Arjun, Ridam, Amrit and Saeed. The PM does not vote here.
    chain.vote(id, wallets.Arjun, [login_, search, pay]);
    chain.vote(id, wallets.Ridam, [login_, search, pay]);
    chain.vote(id, wallets.Amrit, [login_, search, cart]);
    chain.vote(id, wallets.Saeed, [pay, cart, notif]);
    chain.close(id);
    chain.finalise(id);

    const res = await sync(pmToken, created.body.id);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('FINALISED');
    const d = res.body.decision;
    const title = (itemId: string) => items.find((i: any) => i.id === itemId).title;
    expect(d.ranking.map((r: any) => title(r.itemId))).toEqual(['Login', 'Product Search', 'Payment', 'Shopping Cart', 'Notifications', 'User Registration']);
    expect(d.selected.map((s: any) => title(s.itemId))).toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(d.totalPoints).toBe(16);
    expect(d.capacity).toBe(20);
    const skipped = Object.fromEntries(d.skipped.map((s: any) => [title(s.itemId), s.reason]));
    expect(skipped).toEqual({ Payment: 'DOES_NOT_FIT', 'Shopping Cart': 'DOES_NOT_FIT' });
    expect(d.counts[order[1]]).toBe(3);
    expect(d).toMatchObject({ proposalId: created.body.id, onchainId: id, resultHash: expect.stringMatching(/^0x[0-9a-f]{64}$/), finalTxHash: expect.stringMatching(/^0x[0-9a-f]{64}$/) });

    // Syncing again does not create a second decision or change the first.
    const again = await sync(pmToken, created.body.id);
    expect(again.body.decision).toEqual(d);
    expect((await getPool().query('SELECT count(*)::int AS n FROM decisions')).rows[0].n).toBe(1);

    // GET decision and history agree, and the history is visible to team members.
    const decision = await request(app).get(`/api/proposals/${created.body.id}/decision`).set(bearer(pmToken));
    expect(decision.body).toEqual(d);
    const aliceToken = await login(app, 'arjun@example.com');
    const history = await request(app).get(`/api/projects/${projectId}/history`).set(bearer(aliceToken));
    expect(history.body).toHaveLength(1);
    expect(history.body[0].decision).toEqual(d);
    expect(history.body[0].id).toBe(created.body.id);
  });

  it('two simultaneous syncs still give exactly one decision', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const { apiId, id } = await proposalOnChain(w, { quorum: 1 });
    chain.open(id);
    chain.vote(id, w.members[0].wallet!.address, [0, 1]);
    chain.close(id);
    chain.finalise(id);
    const [a, b] = await Promise.all([sync(w.pm.token, apiId), sync(w.members[0].token, apiId)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await getPool().query('SELECT count(*)::int AS n FROM decisions')).rows[0].n).toBe(1);
  });
});

// D-01: an on-chain id is only unique inside one contract, so a restarted chain can reuse id 1.
describe('contract address (defect D-01)', () => {
  it('a second contract can reuse on-chain id 1; the old proposal stays as history', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const first = await proposalOnChain(w);
    expect(first.id).toBe(1);
    expect(first.synced.contractAddress).toBe(CONTRACT_A);

    chain.redeploy(CONTRACT_B); // chain restarted: ids start at 1 again
    const second = await proposalOnChain(w);
    expect(second.id).toBe(1);
    expect(second.synced).toMatchObject({ status: 'DRAFT', onchainId: 1, contractAddress: CONTRACT_B });

    // The old proposal is not asked about the new chain: it is returned unchanged and stays readable.
    const old = await sync(w.pm.token, first.apiId);
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ id: first.apiId, status: 'DRAFT', onchainId: 1, contractAddress: CONTRACT_A });
    expect((await get(w.pm.token, first.apiId)).body.contractAddress).toBe(CONTRACT_A);
    const list = await request(app).get(`/api/projects/${w.projectId}/proposals`).set(bearer(w.pm.token));
    expect(list.body).toHaveLength(2);
  });

  it('the same contract address still refuses to link one on-chain id twice', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const a = await proposalOnChain(w);
    const b = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 2 }));
    const res = await sync(w.pm.token, b.body.id, { txHash: a.txHash });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ONCHAIN_ID_TAKEN');
    // Address comparison ignores letter case.
    chain.address = CONTRACT_A.toLowerCase();
    expect((await sync(w.pm.token, b.body.id, { txHash: a.txHash })).body.error.code).toBe('ONCHAIN_ID_TAKEN');
  });

  it('the database key is (contract address, on-chain id)', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const a = await proposalOnChain(w);
    chain.redeploy(CONTRACT_B);
    await proposalOnChain(w);
    const rows = (await getPool().query('SELECT contract_address, onchain_id FROM proposals ORDER BY contract_address')).rows;
    expect(rows).toEqual([{ contract_address: CONTRACT_A, onchain_id: 1 }, { contract_address: CONTRACT_B, onchain_id: 1 }]);
    await expect(
      getPool().query('UPDATE proposals SET contract_address = $1 WHERE id = $2', [CONTRACT_B, a.apiId]),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('a proposal linked before migration 002 (no address) is adopted by the current contract if it matches', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const { apiId } = await proposalOnChain(w);
    await getPool().query('UPDATE proposals SET contract_address = NULL');
    chain.open(1);
    const res = await sync(w.pm.token, apiId);
    expect(res.body).toMatchObject({ status: 'OPEN', contractAddress: CONTRACT_A });
  });

  it('refuses to sync when no contract address is configured (502)', async () => {
    const w = await makeProjectWithTeam(app, { members: 2 });
    const created = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds));
    const saved = chain.contractAddress;
    chain.contractAddress = () => null as any;
    try {
      const res = await sync(w.pm.token, created.body.id);
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('CHAIN_UNAVAILABLE');
    } finally {
      chain.contractAddress = saved;
    }
  });
});
