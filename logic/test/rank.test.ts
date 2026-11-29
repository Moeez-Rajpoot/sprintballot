import { describe, expect, it } from 'vitest';
import { rankItems } from '../src';
import { item } from './helpers';

describe('rankItems', () => {
  it('orders by votes, highest first, with ranks starting at 1', () => {
    const ranked = rankItems([item('a', 1), item('b', 1), item('c', 1)], { a: 1, b: 5, c: 3 });
    expect(ranked.map((r) => [r.itemId, r.votes, r.rank])).toEqual([['b', 5, 1], ['c', 3, 2], ['a', 1, 3]]);
  });
  it('breaks ties by position in the candidate list, never by story points', () => {
    const ranked = rankItems([item('a', 13), item('b', 1), item('c', 5)], { a: 2, b: 2, c: 2 });
    expect(ranked.map((r) => r.itemId)).toEqual(['a', 'b', 'c']);
  });
  it('treats missing, negative and invalid votes as zero', () => {
    const ranked = rankItems([item('a', 1), item('b', 1), item('c', 1)], { b: -4, c: NaN });
    expect(ranked.map((r) => r.votes)).toEqual([0, 0, 0]);
    expect(ranked.map((r) => r.itemId)).toEqual(['a', 'b', 'c']);
  });
  it('returns an empty list for no items', () => {
    expect(rankItems([], {})).toEqual([]);
  });
  it('ignores a repeated id after its first appearance', () => {
    const ranked = rankItems([item('a', 1, [], 'First'), item('a', 9, [], 'Second')], { a: 1 });
    expect(ranked).toHaveLength(1);
    expect(ranked[0].title).toBe('First');
  });
  it('does not change the input', () => {
    const items = [item('a', 1), item('b', 1)];
    const copy = JSON.parse(JSON.stringify(items));
    rankItems(items, { b: 3 });
    expect(items).toEqual(copy);
  });
});
