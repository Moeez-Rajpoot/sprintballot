// Requirement tests for the voting checks of the project flow (PDF section 16):
//   F1 valid member can vote, F2 non-member cannot, F3 no double vote, F4 late vote rejected.
// Also the proposal-state check and the selection rules from spec section 1.
import { describe, it, expect } from 'vitest';
import { type Contract } from 'ethers';
import { expectRevert, mineAt, sendAt } from '../helpers/chain.ts';
import { GAS, castVote, setupScenario } from '../helpers/scenario.ts';

describe('Contract: voting', () => {
  it('C-20 (F1) an eligible member can vote; the ballot, the counts and the event are recorded', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start); // the voting window is now open
    await castVote(s, s.voters[0], [0, 2]);

    expect(await s.gov.hasVoted(1, s.voters[0].address)).toBe(true);
    expect((await s.gov.getBallot(1, s.voters[0].address)).map(Number)).toEqual([0, 2]);
    expect((await s.gov.getCounts(1)).map(Number)).toEqual([1, 0, 1, 0]);
    expect(Number((await s.gov.getProposal(1)).ballots)).toBe(1);

    const events = await s.gov.queryFilter(s.gov.filters.VoteCast());
    expect(events).toHaveLength(1);
    const e: any = (events[0] as any).args;
    expect(e.voter).toBe(s.voters[0].address);
    expect(e.selections.map(Number)).toEqual([0, 2]);
  });

  it('C-21 (F1) every eligible member can vote and the counts add up', async () => {
    const s = await setupScenario({ open: true, voterCount: 4, maxSelections: 2, quorum: 0 });
    await mineAt(s.provider, s.start);
    await castVote(s, s.voters[0], [0, 1]);
    await castVote(s, s.voters[1], [1]);
    await castVote(s, s.voters[2], [1, 3]);
    await castVote(s, s.voters[3], [3, 2]);
    // item 0: 1 vote, item 1: 3 votes, item 2: 1 vote, item 3: 2 votes
    expect((await s.gov.getCounts(1)).map(Number)).toEqual([1, 3, 1, 2]);
    expect(Number((await s.gov.getProposal(1)).ballots)).toBe(4);
  });

  it('C-22 (F2) a wallet that is not in the voter list cannot vote', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start);
    expect(await s.gov.isEligible(1, s.outsider.address)).toBe(false);
    expect(await s.gov.isEligible(1, s.voters[0].address)).toBe(true);
    await expectRevert(castVote(s, s.outsider, [0]), 'NotEligible');
    expect(Number((await s.gov.getProposal(1)).ballots)).toBe(0);
  });

  it('C-23 (F2) the Project Manager cannot vote unless the PM is also in the voter list', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start);
    await expectRevert(castVote(s, s.pm, [0]), 'NotEligible');
  });

  it('C-24 (F3) the same member cannot vote twice, even with a different choice', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start);
    await castVote(s, s.voters[0], [0]);
    await expectRevert(castVote(s, s.voters[0], [0]), 'AlreadyVoted');
    await expectRevert(castVote(s, s.voters[0], [1, 2]), 'AlreadyVoted');
    // The first ballot is still the only one counted.
    expect((await s.gov.getCounts(1)).map(Number)).toEqual([1, 0, 0, 0]);
    expect(Number((await s.gov.getProposal(1)).ballots)).toBe(1);
  });

  it('C-25 (F4) a vote one second before the end time is accepted', async () => {
    const s = await setupScenario({ open: true });
    await sendAt(s.provider, s.end - 1, (o) => (s.gov.connect(s.voters[0]) as Contract).vote(1, [1], o));
    expect(await s.gov.hasVoted(1, s.voters[0].address)).toBe(true);
  });

  it('C-26 (F4) a vote exactly at the end time is rejected with OutsideVotingWindow', async () => {
    const s = await setupScenario({ open: true });
    await expectRevert(
      sendAt(s.provider, s.end, (o) => (s.gov.connect(s.voters[0]) as Contract).vote(1, [1], o)), 'OutsideVotingWindow');
    expect(await s.gov.hasVoted(1, s.voters[0].address)).toBe(false);
  });

  it('C-27 (F4) a vote after the end time is rejected, even though the proposal was never closed', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.end + 3600);
    expect(Number((await s.gov.getProposal(1)).state)).toBe(1); // still OPEN
    await expectRevert(castVote(s, s.voters[0], [1]), 'OutsideVotingWindow');
  });

  it('C-28 a vote one second before the start time is rejected', async () => {
    const s = await setupScenario({ open: true });
    await expectRevert(
      sendAt(s.provider, s.start - 1, (o) => (s.gov.connect(s.voters[0]) as Contract).vote(1, [1], o)), 'OutsideVotingWindow');
  });

  it('C-29 a vote exactly at the start time is accepted', async () => {
    const s = await setupScenario({ open: true });
    await sendAt(s.provider, s.start, (o) => (s.gov.connect(s.voters[0]) as Contract).vote(1, [1], o));
    expect(await s.gov.hasVoted(1, s.voters[0].address)).toBe(true);
  });

  it('C-30 voting is refused while the proposal is still DRAFT', async () => {
    const s = await setupScenario({ open: false });
    await mineAt(s.provider, s.start + 10);
    await expectRevert(castVote(s, s.voters[0], [0]), 'InvalidState');
  });

  it('C-31 voting is refused after the proposal is CLOSED', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.end);
    await (await s.gov.closeProposal(1, GAS)).wait();
    await expectRevert(castVote(s, s.voters[0], [0]), 'InvalidState');
  });

  it('C-32 voting on a proposal that does not exist is refused', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start);
    await expectRevert((s.gov.connect(s.voters[0]) as Contract).vote(42, [0], GAS), 'ProposalNotFound');
  });

  describe('selection rules', () => {
    it('C-33 an empty ballot is refused with InvalidSelection', async () => {
      const s = await setupScenario({ open: true });
      await mineAt(s.provider, s.start);
      await expectRevert(castVote(s, s.voters[0], []), 'InvalidSelection');
    });

    it('C-34 more items than maxSelections is refused with TooManySelections', async () => {
      const s = await setupScenario({ open: true, maxSelections: 2 });
      await mineAt(s.provider, s.start);
      await expectRevert(castVote(s, s.voters[0], [0, 1, 2]), 'TooManySelections');
    });

    it('C-35 exactly maxSelections items is accepted, and so is a single item', async () => {
      const s = await setupScenario({ open: true, maxSelections: 3 });
      await mineAt(s.provider, s.start);
      await castVote(s, s.voters[0], [0, 1, 2]);
      await castVote(s, s.voters[1], [3]);
      expect((await s.gov.getCounts(1)).map(Number)).toEqual([1, 1, 1, 1]);
    });

    it('C-36 a candidate position that does not exist is refused with InvalidSelection', async () => {
      const s = await setupScenario({ open: true, itemCount: 4 });
      await mineAt(s.provider, s.start);
      await expectRevert(castVote(s, s.voters[0], [4]), 'InvalidSelection');
      await expectRevert(castVote(s, s.voters[0], [0, 200]), 'InvalidSelection');
    });

    it('C-37 choosing the same item twice is refused with DuplicateSelection', async () => {
      const s = await setupScenario({ open: true });
      await mineAt(s.provider, s.start);
      await expectRevert(castVote(s, s.voters[0], [1, 1]), 'DuplicateSelection');
    });

    it('C-38 a refused ballot changes nothing: counts stay zero and the member may vote again', async () => {
      const s = await setupScenario({ open: true });
      await mineAt(s.provider, s.start);
      await expectRevert(castVote(s, s.voters[0], [1, 1]), 'DuplicateSelection');
      expect(await s.gov.hasVoted(1, s.voters[0].address)).toBe(false);
      expect((await s.gov.getCounts(1)).map(Number)).toEqual([0, 0, 0, 0]);
      await castVote(s, s.voters[0], [1, 2]);
      expect((await s.gov.getCounts(1)).map(Number)).toEqual([0, 1, 1, 0]);
    });
  });

  it('C-39 getCounts can be read while voting is still open (the chain is public)', async () => {
    const s = await setupScenario({ open: true });
    await mineAt(s.provider, s.start);
    await castVote(s, s.voters[0], [2]);
    expect(Number((await s.gov.getProposal(1)).state)).toBe(1);
    expect((await s.gov.getCounts(1)).map(Number)).toEqual([0, 0, 1, 0]);
  });
});
