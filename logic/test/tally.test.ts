import { describe, expect, it } from 'vitest';
import { tallyBallots, votesFromContractCounts } from '../src';

describe('tallyBallots', () => {
  it('counts one vote per selected item', () => {
    const counts = tallyBallots(['a', 'b', 'c'], [['a', 'b'], ['a'], ['c', 'a']]);
    expect(counts).toEqual({ a: 3, b: 1, c: 1 });
  });
  it('gives zero to items nobody chose', () => {
    expect(tallyBallots(['a', 'b'], [['a']])).toEqual({ a: 1, b: 0 });
  });
  it('handles no ballots and no candidates', () => {
    expect(tallyBallots(['a'], [])).toEqual({ a: 0 });
    expect(tallyBallots([], [['a']])).toEqual({});
  });
  it('ignores unknown ids and counts a repeated id in one ballot once', () => {
    expect(tallyBallots(['a', 'b'], [['a', 'a', 'zzz', 'toString']])).toEqual({ a: 1, b: 0 });
  });
});

describe('votesFromContractCounts', () => {
  it('maps counts by position', () => {
    expect(votesFromContractCounts(['a', 'b', 'c'], [3, 0, 2])).toEqual({ a: 3, b: 0, c: 2 });
  });
  it('accepts bigint values as returned by ethers', () => {
    expect(votesFromContractCounts(['a', 'b'], [4n, 1n])).toEqual({ a: 4, b: 1 });
  });
  it('handles empty input', () => {
    expect(votesFromContractCounts([], [])).toEqual({});
  });
  it('throws when the lengths differ', () => {
    expect(() => votesFromContractCounts(['a', 'b'], [1])).toThrow(RangeError);
  });
  it('keeps the first count when a candidate id is repeated', () => {
    expect(votesFromContractCounts(['a', 'a'], [5, 9])).toEqual({ a: 5 });
  });
});
