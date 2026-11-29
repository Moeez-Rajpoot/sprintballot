// Requirement tests for the proposal life cycle:
//   F5 cannot finalise before voting closes, F6 quorum failure blocks finalisation, F7 result calculated correctly.
import { describe, it, expect } from 'vitest';
import { AbiCoder, keccak256, type Contract } from 'ethers';
import { expectRevert, mineAt, sendAt } from '../helpers/chain.ts';
import { GAS, castVote, setupScenario, type Scenario } from '../helpers/scenario.ts';
import { loadFixture } from '../helpers/paths.ts';

const state = async (s: Scenario) => Number((await s.gov.getProposal(1)).state);
const DRAFT = 0, OPEN = 1, CLOSED = 2, FINALISED = 3, FAILED = 4;

// Open, let members vote, wait for the end time, close. Returns the scenario in state CLOSED.
async function closedWith(ballots: number[][], options = {}) {
  const s = await setupScenario({ open: true, ...options });
  await mineAt(s.provider, s.start);
  for (let i = 0; i < ballots.length; i++) await castVote(s, s.voters[i], ballots[i]);
  await mineAt(s.provider, s.end);
  await (await s.gov.closeProposal(1, GAS)).wait();
  return s;
}

describe('Contract: opening and closing', () => {
  it('C-40 openProposal moves DRAFT to OPEN and emits ProposalOpened', async () => {
    const s = await setupScenario();
    expect(await state(s)).toBe(DRAFT);
    await (await s.gov.openProposal(1, GAS)).wait();
    expect(await state(s)).toBe(OPEN);
    expect(await s.gov.queryFilter(s.gov.filters.ProposalOpened())).toHaveLength(1);
  });

  it('C-41 a proposal cannot be opened twice', async () => {
    const s = await setupScenario({ open: true });
    await expectRevert(s.gov.openProposal(1, GAS), 'InvalidState');
  });

  it('C-42 only the Project Manager can open, close, finalise or mark failed', async () => {
    const s = await setupScenario({ open: true });
    const member = s.gov.connect(s.voters[0]) as Contract;
    await expectRevert(member.openProposal(1, GAS), 'NotProjectManager');
    await expectRevert(member.closeProposal(1, GAS), 'NotProjectManager');
    await expectRevert(member.finalise(1, GAS), 'NotProjectManager');
    await expectRevert(member.markFailed(1, GAS), 'NotProjectManager');
  });

  it('C-43 close, finalise and markFailed are refused while the proposal is DRAFT', async () => {
    const s = await setupScenario();
    await expectRevert(s.gov.closeProposal(1, GAS), 'InvalidState');
    await expectRevert(s.gov.finalise(1, GAS), 'InvalidState');
    await expectRevert(s.gov.markFailed(1, GAS), 'InvalidState');
  });

  it('C-44 closing one second before the end time is refused with VotingStillOpen', async () => {
    const s = await setupScenario({ open: true });
    await expectRevert(sendAt(s.provider, s.end - 1, (o) => s.gov.closeProposal(1, o)), 'VotingStillOpen');
    expect(await state(s)).toBe(OPEN);
  });

  it('C-45 closing exactly at the end time works and emits ProposalClosed', async () => {
    const s = await setupScenario({ open: true });
    await sendAt(s.provider, s.end, (o) => s.gov.closeProposal(1, o));
    expect(await state(s)).toBe(CLOSED);
    expect(await s.gov.queryFilter(s.gov.filters.ProposalClosed())).toHaveLength(1);
  });

  it('C-46 a proposal cannot be closed twice', async () => {
    const s = await closedWith([[0]]);
    await expectRevert(s.gov.closeProposal(1, GAS), 'InvalidState');
  });
});

describe('Contract: finalising (F5, F6, F7)', () => {
  it('C-50 (F5) finalise is refused while voting is still open', async () => {
    const s = await setupScenario({ open: true, quorum: 0 });
    await mineAt(s.provider, s.start);
    await castVote(s, s.voters[0], [0]);
    await expectRevert(s.gov.finalise(1, GAS), 'InvalidState');
    expect(await state(s)).toBe(OPEN);
  });

  it('C-51 (F5) finalise is refused after the end time if the proposal was not closed yet', async () => {
    const s = await setupScenario({ open: true, quorum: 0 });
    await mineAt(s.provider, s.end + 10);
    await expectRevert(s.gov.finalise(1, GAS), 'InvalidState');
    expect(await state(s)).toBe(OPEN);
  });

  it('C-52 (F6) finalise is refused with QuorumNotMet when too few members voted', async () => {
    const s = await closedWith([[0, 1], [1, 2]], { quorum: 3, voterCount: 5 });
    await expectRevert(s.gov.finalise(1, GAS), 'QuorumNotMet');
    expect(await state(s)).toBe(CLOSED); // the failed attempt changed nothing
  });

  it('C-53 (F6) markFailed ends a proposal that missed its quorum in state FAILED and emits ProposalFailed', async () => {
    const s = await closedWith([[0, 1], [1, 2]], { quorum: 3, voterCount: 5 });
    await (await s.gov.markFailed(1, GAS)).wait();
    expect(await state(s)).toBe(FAILED);
    const e: any = ((await s.gov.queryFilter(s.gov.filters.ProposalFailed()))[0] as any).args;
    expect([Number(e.ballots), Number(e.quorum)]).toEqual([2, 3]);
    await expectRevert(s.gov.finalise(1, GAS), 'InvalidState'); // a failed proposal can never be finalised
  });

  it('C-54 (F6) markFailed is refused with QuorumMet when the quorum was reached', async () => {
    const s = await closedWith([[0], [1], [2]], { quorum: 3 });
    await expectRevert(s.gov.markFailed(1, GAS), 'QuorumMet');
    expect(await state(s)).toBe(CLOSED);
  });

  it('C-55 markFailed is refused unless the proposal is CLOSED', async () => {
    const s = await setupScenario({ open: true, quorum: 3 });
    await expectRevert(s.gov.markFailed(1, GAS), 'InvalidState');
  });

  it('C-56 (F6) the quorum is counted in ballots: exactly the quorum is enough', async () => {
    const s = await closedWith([[0], [1], [2]], { quorum: 3 });
    await (await s.gov.finalise(1, GAS)).wait();
    expect(await state(s)).toBe(FINALISED);
  });

  it('C-57 (F7) finalise stores the exact counts, ballots and result hash and emits ProposalFinalised', async () => {
    const s = await closedWith([[0, 1], [1, 2], [1, 3]], { quorum: 3 });
    await (await s.gov.finalise(1, GAS)).wait();
    expect(await state(s)).toBe(FINALISED);

    // Counts worked out by hand: item0 1, item1 3, item2 1, item3 1.
    const result = await s.gov.getResult(1);
    expect(result.counts.map(Number)).toEqual([1, 3, 1, 1]);
    expect(Number(result.ballots)).toBe(3);

    // The result hash is keccak256(abi.encode(id, itemRefs, counts, ballots)), rebuilt here independently.
    const expected = keccak256(AbiCoder.defaultAbiCoder().encode(
      ['uint256', 'bytes32[]', 'uint32[]', 'uint32'], [1, s.itemRefs, [1, 3, 1, 1], 3]));
    expect(result.resultHash).toBe(expected);
    expect((await s.gov.getProposal(1)).resultHash).toBe(expected);

    const e: any = ((await s.gov.queryFilter(s.gov.filters.ProposalFinalised()))[0] as any).args;
    expect(e.counts.map(Number)).toEqual([1, 3, 1, 1]);
    expect(Number(e.ballots)).toBe(3);
    expect(e.resultHash).toBe(expected);
  });

  it('C-58 (F7) the e-commerce ballots give the hand-calculated counts [0,3,3,2,3,1]', async () => {
    const fx = loadFixture('ecommerce_ballots');
    const order: string[] = fx.candidateOrder;
    const members = Object.keys(fx.ballotsByMember);
    const ballots = members.map((m) => (fx.ballotsByMember[m] as string[]).map((item) => order.indexOf(item)));
    const s = await closedWith(ballots, { itemCount: 6, voterCount: 5, maxSelections: fx.maxSelections, quorum: fx.quorum });
    await (await s.gov.finalise(1, GAS)).wait();
    const result = await s.gov.getResult(1);
    expect(result.counts.map(Number)).toEqual(fx.expectedCountsByPosition);
    expect(Number(result.ballots)).toBe(fx.expectedBallots);
  });

  it('C-59 with no quorum (0) a proposal with zero ballots can be finalised with all counts zero', async () => {
    const s = await closedWith([], { quorum: 0 });
    await (await s.gov.finalise(1, GAS)).wait();
    const result = await s.gov.getResult(1);
    expect(result.counts.map(Number)).toEqual([0, 0, 0, 0]);
    expect(Number(result.ballots)).toBe(0);
  });

  it('C-60 a finalised proposal cannot be finalised, failed, closed or voted on again', async () => {
    const s = await closedWith([[0]], { quorum: 1 });
    await (await s.gov.finalise(1, GAS)).wait();
    await expectRevert(s.gov.finalise(1, GAS), 'InvalidState');
    await expectRevert(s.gov.markFailed(1, GAS), 'InvalidState');
    await expectRevert(s.gov.closeProposal(1, GAS), 'InvalidState');
    await expectRevert(castVote(s, s.voters[1], [0]), 'InvalidState');
  });

  it('C-61 getResult only works for a FINALISED proposal', async () => {
    const draft = await setupScenario();
    await expectRevert(draft.gov.getResult(1), 'InvalidState');
    const open = await setupScenario({ open: true });
    await expectRevert(open.gov.getResult(1), 'InvalidState');
    const closed = await closedWith([[0]], { quorum: 1 });
    await expectRevert(closed.gov.getResult(1), 'InvalidState');
    const failed = await closedWith([[0]], { quorum: 3 });
    await (await failed.gov.markFailed(1, GAS)).wait();
    await expectRevert(failed.gov.getResult(1), 'InvalidState');
  });

  it('C-62 only the Project Manager can finalise', async () => {
    const s = await closedWith([[0]], { quorum: 1 });
    await expectRevert((s.gov.connect(s.voters[0]) as Contract).finalise(1, GAS), 'NotProjectManager');
  });
});

describe('Contract: the decision record can be retrieved later (F9)', () => {
  it('C-70 anyone can read the final result and it matches the ProposalFinalised event and the transaction', async () => {
    const s = await closedWith([[0, 1], [1, 2], [1, 3]], { quorum: 3 });
    const tx = await s.gov.finalise(1, GAS);
    const receipt = await tx.wait();

    // A reader that has no wallet at all (a plain provider).
    const reader = s.gov.connect(s.provider) as Contract;
    const result = await reader.getResult(1);
    const logs = await reader.queryFilter(reader.filters.ProposalFinalised(1), receipt!.blockNumber, receipt!.blockNumber);
    expect(logs).toHaveLength(1);
    expect(logs[0].transactionHash).toBe(tx.hash);
    expect((logs[0] as any).args.resultHash).toBe(result.resultHash);

    // The transaction hash can be looked up on the chain.
    const found = await s.provider.getTransactionReceipt(tx.hash);
    expect(found?.status).toBe(1);
    expect(found?.to?.toLowerCase()).toBe((await s.gov.getAddress()).toLowerCase());
  });

  it('C-71 the result hash is different for a different result', async () => {
    const a = await closedWith([[0], [1], [1]], { quorum: 3 });
    await (await a.gov.finalise(1, GAS)).wait();
    const b = await closedWith([[0], [0], [1]], { quorum: 3 });
    await (await b.gov.finalise(1, GAS)).wait();
    expect((await a.gov.getResult(1)).resultHash).not.toBe((await b.gov.getResult(1)).resultHash);
  });
});
