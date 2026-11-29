// API integration tests for the whole governance flow, with a real chain, real database and real back end:
//   create in API -> create on chain -> open -> vote -> close -> finalise -> decision -> history.
// The test plays the part of the front end: it signs the transactions, the API only reads the chain.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, inject } from 'vitest';
import { Contract } from 'ethers';
import { Api, createWorld, signUpManager, type World } from '../helpers/api.ts';
import {
  chain, createDraftProposal, createOnChain, fastForward, memberVotes, pmCalls, sync, GAS,
} from '../helpers/flow.ts';
import { expectRevert } from '../helpers/chain.ts';
import { BACKEND_DIR } from '../helpers/paths.ts';
import { API_PORT, startBackend } from '../helpers/stack.ts';

const api = new Api();
let world: World;
let outsider: { token: string };

// Counts may come back as a list (by position) or as a map (by item id). Turn both into a list by position.
function countsByPosition(counts: any, itemIds: string[]): number[] {
  return Array.isArray(counts) ? counts.map(Number) : itemIds.map((id) => Number(counts[id]));
}
const keyOf = (world: World) => Object.fromEntries(Object.entries(world.items).map(([key, id]) => [id, key]));

beforeAll(async () => {
  world = await createWorld(api);
  outsider = await signUpManager(api, 'flow-outsider');
});

describe('API: the full governance flow (F1, F7, F8, F9)', () => {
  // State shared by the steps below, which must run in this order.
  const s: Record<string, any> = {};

  it('A-80 syncing with the create transaction links the API proposal to the chain proposal', async () => {
    const draft = await createDraftProposal(world, { title: 'A-80 e-commerce proposal' });
    expect(draft.status).toBe(201);
    s.proposal = draft.body;
    s.itemIds = draft.body.candidates.map((c: any) => c.itemId);
    s.createTx = await createOnChain(draft.body);

    const res = await sync(api, world.pm.token, s.proposal.id, s.createTx);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DRAFT');
    expect(Number(res.body.onchainId)).toBeGreaterThan(0);
    expect(res.body.createTxHash).toBe(s.createTx);
    s.onchainId = Number(res.body.onchainId);
  });

  it('A-81 sync is idempotent: calling it again changes nothing', async () => {
    const one = await sync(api, world.pm.token, s.proposal.id);
    const two = await sync(api, world.members.alice.token, s.proposal.id);
    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    expect(two.body).toEqual(one.body);
    expect(two.body.status).toBe('DRAFT');
  });

  it('A-82 after the PM opens the proposal on chain, sync shows OPEN', async () => {
    await pmCalls('openProposal', s.onchainId);
    const res = await sync(api, world.pm.token, s.proposal.id);
    expect(res.body.status).toBe('OPEN');
  });

  it('A-83 members vote on chain; sync shows who has voted and the number of ballots, but no counts yet', async () => {
    const order: string[] = world.ballots.candidateOrder;
    for (const [name, picks] of Object.entries<string[]>(world.ballots.ballotsByMember)) {
      await memberVotes(world.members[name], s.onchainId, picks.map((k) => order.indexOf(k)));
    }
    const res = await sync(api, world.members.alice.token, s.proposal.id);
    expect(res.body.status).toBe('OPEN');
    expect(res.body.ballots).toBe(4);

    const read = await api.get(`/proposals/${s.proposal.id}`, world.members.bob.token);
    expect(read.status).toBe(200);
    const voted = Object.fromEntries(read.body.voters.map((v: any) => [v.name.toLowerCase(), v.hasVoted]));
    expect(voted).toMatchObject({ alice: true, bob: true, carol: true, dave: true, erin: false });
    expect(read.body.counts ?? null).toBeNull();
    expect(read.body.decision ?? null).toBeNull();
  });

  it('A-84 a second vote by the same member is rejected by the chain, and nothing changes in the API', async () => {
    const { provider, governance } = chain();
    const alice = governance(world.members.alice.wallet.connect(provider));
    await expectRevert((alice as Contract).vote(s.onchainId, [0], GAS), 'AlreadyVoted');
    const res = await sync(api, world.pm.token, s.proposal.id);
    expect(res.body.ballots).toBe(4);
  });

  it('A-85 closing the proposal before the end time is rejected by the chain', async () => {
    await expectRevert(pmCalls('closeProposal', s.onchainId), 'VotingStillOpen');
  });

  it('A-86 after the end time the PM closes it; sync shows CLOSED and now the counts are visible', async () => {
    await fastForward(3700);
    await pmCalls('closeProposal', s.onchainId);
    const res = await sync(api, world.pm.token, s.proposal.id);
    expect(res.body.status).toBe('CLOSED');
    const member = await api.get(`/proposals/${s.proposal.id}`, world.members.erin.token);
    expect(countsByPosition(member.body.counts, s.itemIds)).toEqual(world.ballots.expectedCountsByPosition);
    expect(member.body.decision ?? null).toBeNull();
  });

  it('A-87 after finalise, sync saves a decision with the expected sprint backlog', async () => {
    s.finaliseTx = await pmCalls('finalise', s.onchainId);
    const res = await sync(api, world.pm.token, s.proposal.id);
    expect(res.body.status).toBe('FINALISED');

    const fx = world.fixture;
    const key = keyOf(world);
    const d = res.body.decision;
    expect(d).toBeTruthy();
    expect(d.ranking.map((r: any) => key[r.itemId])).toEqual(fx.expectedRanking);
    expect(d.selected.map((x: any) => key[x.itemId])).toEqual(fx.expectedSprintBuildOrder);
    expect(d.totalPoints).toBe(fx.expectedTotalPoints);
    expect(d.capacity).toBe(fx.capacity);
    const skipped = Object.fromEntries(d.skipped.map((x: any) => [key[x.itemId], x.reason]));
    expect(skipped).toEqual(fx.expectedSkipped);
    expect(d.selected.find((x: any) => key[x.itemId] === 'registration').reason).toBe('REQUIRED_BY_OTHER');
    s.decision = d;
  });

  it('A-88 the decision is linked to the chain record: on-chain id, result hash and finalise transaction', async () => {
    const { provider, governance } = chain();
    const onChain = await governance(provider as any).getResult(s.onchainId);
    expect(s.decision.resultHash).toBe(onChain.resultHash);
    expect(Number(s.decision.onchainId)).toBe(s.onchainId);
    expect(countsByPosition(s.decision.counts, s.itemIds)).toEqual(onChain.counts.map(Number));
    expect(s.decision.finalTxHash).toBe(s.finaliseTx);
  });

  it('A-89 GET /decision returns the same decision, also for a team member', async () => {
    const asPm = await api.get(`/proposals/${s.proposal.id}/decision`, world.pm.token);
    const asMember = await api.get(`/proposals/${s.proposal.id}/decision`, world.members.dave.token);
    expect(asPm.status).toBe(200);
    expect(asMember.body).toEqual(asPm.body);
    expect(asPm.body.resultHash).toBe(s.decision.resultHash);
  });

  it('A-90 the history lists the finalised proposal, newest first, with its decision', async () => {
    const res = await api.get(`/projects/${world.projectId}/history`, world.members.carol.token);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
    const entry = res.body.find((h: any) => (h.proposal?.id ?? h.id ?? h.proposalId) === s.proposal.id) ?? res.body[0];
    expect(JSON.stringify(entry)).toContain(s.decision.resultHash);
    expect(JSON.stringify(entry)).toContain(s.finaliseTx);
  });

  it('A-91 syncing again after finalisation keeps exactly one, unchanged decision', async () => {
    const again = await sync(api, world.pm.token, s.proposal.id);
    expect(again.body.decision).toEqual(s.decision);
    const history = await api.get(`/projects/${world.projectId}/history`, world.pm.token);
    expect(JSON.stringify(history.body).split(s.decision.resultHash).length - 1).toBe(1);
  });

  it('A-92 a person outside the project cannot read the decision or the history', async () => {
    expect((await api.get(`/proposals/${s.proposal.id}/decision`, outsider.token)).status).toBe(404);
    expect((await api.get(`/projects/${world.projectId}/history`, outsider.token)).status).toBe(404);
  });
});

describe('API: quorum not reached (F6)', () => {
  const s: Record<string, any> = {};

  it('A-100 with 2 ballots and quorum 4, the chain refuses finalise and the API shows CLOSED without a decision', async () => {
    const draft = await createDraftProposal(world, { title: 'A-100 quorum failure', quorum: 4, maxSelections: 2 });
    s.proposal = draft.body;
    const synced = await sync(api, world.pm.token, draft.body.id, await createOnChain(draft.body));
    s.onchainId = Number(synced.body.onchainId);
    await pmCalls('openProposal', s.onchainId);
    await memberVotes(world.members.alice, s.onchainId, [0, 1]);
    await memberVotes(world.members.bob, s.onchainId, [1, 2]);
    await fastForward(3700);
    await pmCalls('closeProposal', s.onchainId);

    await expectRevert(pmCalls('finalise', s.onchainId), 'QuorumNotMet');
    const res = await sync(api, world.pm.token, draft.body.id);
    expect(res.body.status).toBe('CLOSED');
    expect(res.body.ballots).toBe(2);
    expect(res.body.decision ?? null).toBeNull();
  });

  it('A-101 after markFailed the API shows FAILED, the counts, and still no decision', async () => {
    await pmCalls('markFailed', s.onchainId);
    const res = await sync(api, world.pm.token, s.proposal.id);
    expect(res.body.status).toBe('FAILED');
    const read = await api.get(`/proposals/${s.proposal.id}`, world.members.erin.token);
    expect(countsByPosition(read.body.counts, s.proposal.candidates.map((c: any) => c.itemId))).toEqual([1, 2, 1, 0, 0, 0]);
    expect(read.body.decision ?? null).toBeNull();
    expect((await api.get(`/proposals/${s.proposal.id}/decision`, world.pm.token)).status).toBeGreaterThanOrEqual(404);
  });

  it('A-102 a failed proposal does not appear in the governance history', async () => {
    const history = await api.get(`/projects/${world.projectId}/history`, world.pm.token);
    expect(JSON.stringify(history.body)).not.toContain(s.proposal.id);
  });
});

describe('API: history with two decisions', () => {
  it('A-103 two finalised proposals both appear in the history, the newest first', async () => {
    const run = async (title: string) => {
      const draft = await createDraftProposal(world, { title, quorum: 1, maxSelections: 2 });
      const synced = await sync(api, world.pm.token, draft.body.id, await createOnChain(draft.body));
      const onchainId = Number(synced.body.onchainId);
      await pmCalls('openProposal', onchainId);
      await memberVotes(world.members.alice, onchainId, [1, 2]);
      await fastForward(3700);
      await pmCalls('closeProposal', onchainId);
      await pmCalls('finalise', onchainId);
      const done = await sync(api, world.pm.token, draft.body.id);
      expect(done.body.status).toBe('FINALISED');
      return draft.body.id as string;
    };
    const first = await run('A-103 first');
    const second = await run('A-103 second');
    const history = await api.get(`/projects/${world.projectId}/history`, world.pm.token);
    const text = (entry: unknown) => JSON.stringify(entry);
    const positionOf = (id: string) => history.body.findIndex((h: any) => text(h).includes(id));
    expect(positionOf(first)).toBeGreaterThanOrEqual(0);
    expect(positionOf(second)).toBeGreaterThanOrEqual(0);
    expect(positionOf(second)).toBeLessThan(positionOf(first));
  });
});

describe('API: several syncs at the same moment', () => {
  it('A-104 five simultaneous syncs right after finalise all succeed and leave exactly one decision', async () => {
    const draft = await createDraftProposal(world, { title: 'A-104 parallel sync', quorum: 1, maxSelections: 2 });
    const synced = await sync(api, world.pm.token, draft.body.id, await createOnChain(draft.body));
    const onchainId = Number(synced.body.onchainId);
    await pmCalls('openProposal', onchainId);
    await memberVotes(world.members.bob, onchainId, [1, 2]);
    await fastForward(3700);
    await pmCalls('closeProposal', onchainId);
    await pmCalls('finalise', onchainId);

    const tokens = [world.pm.token, world.members.alice.token, world.members.bob.token, world.members.carol.token, world.members.dave.token];
    const replies = await Promise.all(tokens.map((t) => sync(api, t, draft.body.id)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const history = await api.get(`/projects/${world.projectId}/history`, world.pm.token);
    const mine = history.body.filter((h: any) => JSON.stringify(h).includes(draft.body.id));
    expect(mine).toHaveLength(1);
  });
});

describe('API: the chain is the source of truth (sync safety checks)', () => {
  it('A-110 a transaction hash that does not exist is refused', async () => {
    const draft = await createDraftProposal(world, { title: 'A-110 unknown tx' });
    const res = await sync(api, world.pm.token, draft.body.id, '0x' + 'ab'.repeat(32));
    expect(res.status).toBe(400);
  });

  it('A-111 a transaction that did not create a proposal is refused', async () => {
    const draft = await createDraftProposal(world, { title: 'A-111 wrong tx' });
    await createOnChain(draft.body);
    // The open transaction is a real transaction on the contract, but it did not create anything.
    const { pm, governance } = chain();
    const id = (await governance(pm).proposalCount()) as bigint;
    const openTx = await governance(pm).openProposal(id, GAS);
    await openTx.wait();
    const res = await sync(api, world.pm.token, draft.body.id, openTx.hash);
    expect(res.status).toBe(400);
  });

  it('A-112 the same create transaction cannot be used for two different API proposals', async () => {
    const first = await createDraftProposal(world, { title: 'A-112 first' });
    const second = await createDraftProposal(world, { title: 'A-112 second' });
    const tx = await createOnChain(first.body);
    expect((await sync(api, world.pm.token, first.body.id, tx)).status).toBe(200);
    const clash = await sync(api, world.pm.token, second.body.id, tx);
    expect(clash.status).toBe(409);
  });

  it('A-113 a chain proposal whose rules differ from the API proposal (other quorum) is refused with 409', async () => {
    const draft = await createDraftProposal(world, { title: 'A-113 tampered', quorum: 4 });
    const { pm, governance } = chain();
    const p = draft.body;
    const tx = await governance(pm).createProposal(
      p.candidates.map((c: any) => c.itemRef), p.voters.map((v: any) => v.walletAddress), p.maxSelections,
      Math.floor(Date.parse(p.startTime) / 1000), Math.floor(Date.parse(p.endTime) / 1000), 1, GAS); // quorum 1, not 4
    await tx.wait();
    const res = await sync(api, world.pm.token, p.id, tx.hash);
    expect(res.status).toBe(409);
  });

  it('A-114 when the chain cannot be reached, sync answers 502 CHAIN_UNAVAILABLE', async () => {
    const draft = await createDraftProposal(world, { title: 'A-114 chain down' });
    const linked = await sync(api, world.pm.token, draft.body.id, await createOnChain(draft.body));
    expect(linked.status).toBe(200);

    // A second copy of the back end that points at a port where nothing is listening.
    const broken = await startBackend({ port: API_PORT + 1, rpcUrl: 'http://127.0.0.1:1', contractAddress: inject('stack').contractAddress });
    try {
      const brokenApi = new Api(broken.url);
      const res = await brokenApi.post(`/proposals/${draft.body.id}/sync`, {}, world.pm.token);
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('CHAIN_UNAVAILABLE');
    } finally {
      broken.stop();
    }
  });
});

describe('API: the back end never holds private keys or sends transactions', () => {
  it('A-120 the back end source has no wallet creation, private keys or transaction sending', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) files.push(full);
      }
    };
    walk(path.join(BACKEND_DIR, 'src'));
    expect(files.length).toBeGreaterThan(5);
    // Words that would show up if the server could sign or send transactions.
    const forbidden = [/privateKey/i, /PRIVATE_KEY/, /new\s+Wallet\s*\(/, /sendTransaction/, /\.sendRawTransaction/, /getSigner/, /\bSigner\b/, /\bwallet\.connect/i];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const pattern of forbidden) expect(pattern.test(text), `${path.relative(BACKEND_DIR, file)} matches ${pattern}`).toBe(false);
    }
  });
});
