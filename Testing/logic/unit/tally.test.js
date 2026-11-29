// Unit tests for tally.ts: counting the votes.
// One ballot gives one vote to every item that the voter selected.

import { tallyBallots, votesFromContractCounts } from '../../../logic/src/index';

describe('tallyBallots', () => {
  it('counts one vote for every ballot that selected an item', () => {
    // Three items and three voters
    const ballots = [['a', 'b'], ['a'], ['a', 'c']];

    expect(tallyBallots(['a', 'b', 'c'], ballots)).toEqual({ a: 3, b: 1, c: 1 });
    expect(tallyBallots(['a', 'b'], [])).toEqual({ a: 0, b: 0 }); // nobody voted

    // One person must not be able to vote for the same item two times, and unknown ids are ignored.
    expect(tallyBallots(['a'], [['a', 'a', 'a', 'not-a-candidate']])).toEqual({ a: 1 });
  });
});

describe('votesFromContractCounts', () => {
  // The smart contract gives the counts by position: the first number belongs to the first item, and so on.
  it('matches each count to the item in the same position (also bigint), and refuses a wrong length', () => {
    expect(votesFromContractCounts(['a', 'b', 'c'], [3, 0, 7])).toEqual({ a: 3, b: 0, c: 7 });
    expect(votesFromContractCounts(['a', 'b'], [3n, 1n])).toEqual({ a: 3, b: 1 });
    expect(() => votesFromContractCounts(['a', 'b'], [1])).toThrow(RangeError);
  });
});
