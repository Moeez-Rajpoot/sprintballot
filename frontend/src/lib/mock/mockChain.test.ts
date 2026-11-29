import { id } from 'ethers';
import { beforeEach, describe, expect, it } from 'vitest';
import { devAccount } from '../wallet/accounts';
import { MockChain, MockRevertError, newChainData, STATE } from './mockChain';

const pm = devAccount(0).address;
const alice = devAccount(1).address;
const bob = devAccount(2).address;
const outsider = devAccount(9).address;
const refs = ['a', 'b', 'c'].map(id);

let chain: MockChain;
const create = (overrides: Partial<{ max: number; quorum: number; start: number; end: number }> = {}) => {
  const now = chain.now();
  chain.execute(pm, 'createProposal', [refs, [alice, bob], overrides.max ?? 2, overrides.start ?? now, overrides.end ?? now + 100, overrides.quorum ?? 1]);
  return chain.data.proposals.length;
};
const name = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as MockRevertError).revert?.name; } return 'no error'; };

beforeEach(() => { chain = new MockChain(newChainData(pm)); });

describe('mock chain follows the contract rules', () => {
  it('only the manager can create', () => {
    expect(name(() => chain.execute(alice, 'createProposal', [refs, [alice], 1, 0, chain.now() + 50, 0]))).toBe('NotProjectManager');
  });
  it('rejects invalid parameters', () => {
    expect(name(() => create({ max: 4 }))).toBe('InvalidParameters');
    expect(name(() => create({ quorum: 3 }))).toBe('InvalidParameters');
    expect(name(() => create({ end: chain.now() - 5, start: chain.now() - 10 }))).toBe('InvalidParameters');
  });
  it('lets an eligible member vote once and counts the votes', () => {
    const pid = create();
    chain.execute(pm, 'openProposal', [pid]);
    chain.execute(alice, 'vote', [pid, [0, 2]]);
    expect(chain.get(pid).counts).toEqual([1, 0, 1]);
    expect(name(() => chain.execute(alice, 'vote', [pid, [1]]))).toBe('AlreadyVoted');
  });
  it('rejects bad votes', () => {
    const pid = create();
    expect(name(() => chain.execute(alice, 'vote', [pid, [0]]))).toBe('InvalidState');
    chain.execute(pm, 'openProposal', [pid]);
    expect(name(() => chain.execute(outsider, 'vote', [pid, [0]]))).toBe('NotEligible');
    expect(name(() => chain.execute(alice, 'vote', [pid, []]))).toBe('InvalidSelection');
    expect(name(() => chain.execute(alice, 'vote', [pid, [0, 1, 2]]))).toBe('TooManySelections');
    expect(name(() => chain.execute(alice, 'vote', [pid, [7]]))).toBe('InvalidSelection');
    expect(name(() => chain.execute(alice, 'vote', [pid, [1, 1]]))).toBe('DuplicateSelection');
  });
  it('rejects a late vote and an early close', () => {
    const pid = create();
    chain.execute(pm, 'openProposal', [pid]);
    expect(name(() => chain.execute(pm, 'closeProposal', [pid]))).toBe('VotingStillOpen');
    chain.increaseTime(200);
    expect(name(() => chain.execute(alice, 'vote', [pid, [0]]))).toBe('OutsideVotingWindow');
    chain.execute(pm, 'closeProposal', [pid]);
    expect(chain.get(pid).state).toBe(STATE.CLOSED);
  });
  it('cannot finalise before close', () => {
    const pid = create();
    chain.execute(pm, 'openProposal', [pid]);
    expect(name(() => chain.execute(pm, 'finalise', [pid]))).toBe('InvalidState');
  });
  it('blocks finalise when the quorum is not met, and allows markFailed', () => {
    const pid = create({ quorum: 2 });
    chain.execute(pm, 'openProposal', [pid]);
    chain.execute(alice, 'vote', [pid, [0]]);
    chain.increaseTime(200);
    chain.execute(pm, 'closeProposal', [pid]);
    expect(name(() => chain.execute(pm, 'finalise', [pid]))).toBe('QuorumNotMet');
    chain.execute(pm, 'markFailed', [pid]);
    expect(chain.get(pid).state).toBe(STATE.FAILED);
  });
  it('finalises when the quorum is met and stores a result hash; markFailed is then refused', () => {
    const pid = create({ quorum: 1 });
    chain.execute(pm, 'openProposal', [pid]);
    chain.execute(alice, 'vote', [pid, [0]]);
    chain.increaseTime(200);
    chain.execute(pm, 'closeProposal', [pid]);
    expect(name(() => chain.execute(pm, 'markFailed', [pid]))).toBe('QuorumMet');
    chain.execute(pm, 'finalise', [pid]);
    expect(chain.get(pid).state).toBe(STATE.FINALISED);
    expect(chain.get(pid).resultHash).toMatch(/^0x[0-9a-f]{64}$/);
  });
  it('reports an unknown proposal', () => {
    expect(name(() => chain.execute(pm, 'openProposal', [99]))).toBe('ProposalNotFound');
  });
});
