import { Wallet, id as keccakId } from 'ethers';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { addItem, addMember, addSprint, bearer, createProject, createProposal, linkWallet, makeApp, makeProjectWithTeam, proposalBody, request, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
beforeEach(resetData);
afterAll(shutdown);

describe('creating a proposal', () => {
  it('returns a DRAFT_DB proposal with candidates in the given order and all wallet-linked members as voters', async () => {
    const w = await makeProjectWithTeam(app, { members: 3, items: 4 });
    // A fourth member without a wallet must not become a voter. The PM has no wallet here either.
    await addMember(app, w.pm.token, w.projectId, 'No Wallet', 'nowallet@example.com');
    const order = [w.itemIds[2], w.itemIds[0], w.itemIds[1]];
    const res = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, order, { maxSelections: 2, quorum: 2 }));
    expect(res.status).toBe(201);
    const p = res.body;
    expect(p).toMatchObject({ status: 'DRAFT_DB', projectId: w.projectId, onchainId: null, createTxHash: null, ballots: 0, counts: null, decision: null, maxSelections: 2, quorum: 2, capacity: 20, sprintName: 'Sprint 1' });
    expect(p.candidates.map((c: any) => [c.itemId, c.position])).toEqual(order.map((itemId, i) => [itemId, i]));
    expect(p.candidates[0]).toMatchObject({ itemRef: keccakId(order[0]), title: 'Item 3', storyPoints: 3, dependsOn: [] });
    expect(p.voters).toHaveLength(3);
    expect(p.voters.map((v: any) => v.walletAddress).sort()).toEqual(w.members.map((m) => m.wallet!.address).sort());
    expect(p.voters.every((v: any) => v.hasVoted === false)).toBe(true);
    expect(p.voters.map((v: any) => v.userId)).not.toContain(w.pm.userId);
  });

  it('makes the Project Manager a voter too once the PM has linked a wallet', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const pmWallet = Wallet.createRandom();
    expect((await linkWallet(app, w.pm.token, pmWallet)).status).toBe(200);
    const res = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { maxSelections: 2, quorum: 3 }));
    expect(res.status).toBe(201);
    expect(res.body.voters).toHaveLength(3);
    expect(res.body.voters.map((v: any) => v.userId)).toContain(w.pm.userId);
    expect(res.body.voters.map((v: any) => v.walletAddress)).toContain(pmWallet.address);
  });

  it('puts a wallet on the voter list once, even when several members use it', async () => {
    // The contract refuses the same address twice and counts one ballot per wallet.
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const shared = w.members[0].wallet!;
    await linkWallet(app, w.pm.token, shared);                       // the PM uses the same wallet as member 1
    const res = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 2 }));
    expect(res.status).toBe(201);
    expect(res.body.voters).toHaveLength(2);
    expect(res.body.voters.map((v: any) => v.walletAddress).sort()).toEqual([shared.address, w.members[1].wallet!.address].sort());
    // The member who joined the project first keeps the place (the PM is always the first member).
    expect(res.body.voters.map((v: any) => v.userId)).toContain(w.pm.userId);
    expect(res.body.voters.map((v: any) => v.userId)).not.toContain(w.members[0].userId);
    // The quorum is checked against the two wallets, not the three accounts.
    const tooMany = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 3 }));
    expect(tooMany.body.error.code).toBe('INVALID_QUORUM');
  });

  it('counts the Project Manager when it checks the quorum', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const tooMany = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 3 }));
    expect(tooMany.body.error.code).toBe('INVALID_QUORUM'); // two voters only: the PM has no wallet yet
    await linkWallet(app, w.pm.token, Wallet.createRandom());
    const ok = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { quorum: 3 }));
    expect(ok.status).toBe(201);
  });

  it('freezes the item data and the sprint capacity at creation time', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const res = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { maxSelections: 1 }));
    await request(app).patch(`/api/items/${w.itemIds[0]}`).set(bearer(w.pm.token)).send({ title: 'Renamed', storyPoints: 50 });
    await request(app).patch(`/api/sprints/${w.sprintId}`).set(bearer(w.pm.token)).send({ capacity: 5 });
    const again = await request(app).get(`/api/proposals/${res.body.id}`).set(bearer(w.pm.token));
    expect(again.body.candidates[0]).toMatchObject({ title: 'Item 1', storyPoints: 3 });
    expect(again.body.capacity).toBe(20);
  });

  it('fails with NO_ELIGIBLE_VOTERS when nobody has linked a wallet', async () => {
    const pm = await signup(app, 'pm@example.com');
    const projectId = await createProject(app, pm.token);
    const items = [await addItem(app, pm.token, projectId, 'A'), await addItem(app, pm.token, projectId, 'B')];
    const sprintId = await addSprint(app, pm.token, projectId);
    await addMember(app, pm.token, projectId, 'No Wallet', 'nw@example.com');
    const res = await createProposal(app, pm.token, projectId, proposalBody(sprintId, items, { quorum: 0 }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_ELIGIBLE_VOTERS');
  });

  it('validates the rules the contract enforces', async () => {
    const w = await makeProjectWithTeam(app, { members: 2, items: 3 });
    const base = proposalBody(w.sprintId, w.itemIds);
    const now = Math.floor(Date.now() / 1000);
    const cases: [string, object, string][] = [
      ['one item', { itemIds: [w.itemIds[0]] }, 'VALIDATION_ERROR'],
      ['duplicate item', { itemIds: [w.itemIds[0], w.itemIds[0]] }, 'DUPLICATE_ITEMS'],
      ['33 items', { itemIds: Array.from({ length: 33 }, () => '00000000-0000-4000-8000-000000000001') }, 'VALIDATION_ERROR'],
      ['maxSelections 0', { maxSelections: 0 }, 'INVALID_MAX_SELECTIONS'],
      ['maxSelections above item count', { maxSelections: 4 }, 'INVALID_MAX_SELECTIONS'],
      ['quorum above voter count', { quorum: 3 }, 'INVALID_QUORUM'],
      ['negative quorum', { quorum: -1 }, 'VALIDATION_ERROR'],
      ['end before start', { startTime: new Date((now + 100) * 1000).toISOString(), endTime: new Date((now + 50) * 1000).toISOString() }, 'INVALID_TIMES'],
      ['start a day ago', { startTime: new Date((now - 86400) * 1000).toISOString(), endTime: new Date((now + 86400) * 1000).toISOString() }, 'START_IN_PAST'],
      ['both dates in the past', { startTime: new Date((now - 172800) * 1000).toISOString(), endTime: new Date((now - 86400) * 1000).toISOString() }, 'START_IN_PAST'],
      ['end already passed', { startTime: new Date((now - 120) * 1000).toISOString(), endTime: new Date((now - 60) * 1000).toISOString() }, 'END_IN_PAST'],
      ['bad date', { startTime: 'tomorrow' }, 'VALIDATION_ERROR'],
      ['unknown item', { itemIds: [w.itemIds[0], '00000000-0000-4000-8000-000000000000'] }, 'INVALID_ITEMS'],
      ['unknown sprint', { sprintId: '00000000-0000-4000-8000-000000000000' }, 'INVALID_SPRINT'],
      ['empty title', { title: ' ' }, 'VALIDATION_ERROR'],
    ];
    for (const [name, change, code] of cases) {
      const res = await createProposal(app, w.pm.token, w.projectId, { ...base, ...change });
      expect(res.status, name).toBe(400);
      expect(res.body.error.code, name).toBe(code);
    }
    // A start a few minutes old is fine (the form is prefilled with "now"); the future is fine too.
    const fresh = (startOffset: number) => ({ ...base, startTime: new Date((now + startOffset) * 1000).toISOString(), endTime: new Date((now + 7200) * 1000).toISOString() });
    expect((await createProposal(app, w.pm.token, w.projectId, fresh(-240))).status).toBe(201);
    expect((await createProposal(app, w.pm.token, w.projectId, fresh(3600))).status).toBe(201);
    // quorum 0 (no quorum) and quorum equal to the voter count are fine.
    expect((await createProposal(app, w.pm.token, w.projectId, { ...base, quorum: 0 })).status).toBe(201);
    expect((await createProposal(app, w.pm.token, w.projectId, { ...base, quorum: 2 })).status).toBe(201);
  });

  it('refuses items and sprints from another project', async () => {
    const a = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const b = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const res = await createProposal(app, a.pm.token, a.projectId, proposalBody(a.sprintId, b.itemIds));
    expect(res.body.error.code).toBe('INVALID_ITEMS');
    const res2 = await createProposal(app, a.pm.token, a.projectId, proposalBody(b.sprintId, a.itemIds));
    expect(res2.body.error.code).toBe('INVALID_SPRINT');
  });
});

describe('reading proposals', () => {
  it('lists proposals newest first and gets one by id', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const first = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { title: 'First', maxSelections: 1 }));
    const second = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { title: 'Second', maxSelections: 1 }));
    const list = await request(app).get(`/api/projects/${w.projectId}/proposals`).set(bearer(w.pm.token));
    expect(list.body.map((p: any) => p.title)).toEqual(['Second', 'First']);
    const one = await request(app).get(`/api/proposals/${first.body.id}`).set(bearer(w.members[0].token));
    expect(one.status).toBe(200);
    expect(one.body.id).toBe(first.body.id);
    expect(second.status).toBe(201);
  });

  it('has no decision before the proposal is finalised (404) and an empty history', async () => {
    const w = await makeProjectWithTeam(app, { members: 1, items: 2 });
    const p = await createProposal(app, w.pm.token, w.projectId, proposalBody(w.sprintId, w.itemIds, { maxSelections: 1 }));
    expect((await request(app).get(`/api/proposals/${p.body.id}/decision`).set(bearer(w.pm.token))).status).toBe(404);
    expect((await request(app).get(`/api/projects/${w.projectId}/history`).set(bearer(w.pm.token))).body).toEqual([]);
  });
});
