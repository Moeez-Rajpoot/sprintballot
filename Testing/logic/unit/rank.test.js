// Unit tests for rank.ts: putting the items in order.
// The item with the most votes comes first. When votes are equal, the order of the list decides.
// Story points are never looked at when ranking.

import { rankItems } from '../../../logic/src/index';
import { item } from '../helpers.js';

describe('rankItems', () => {
  it('puts the item with the most votes first and numbers the ranks from 1', () => {
    const items = [item('a', 'A', 1), item('b', 'B', 1), item('c', 'C', 1)];

    const ranking = rankItems(items, { a: 1, b: 5, c: 3 });

    expect(ranking.map((r) => r.itemId)).toEqual(['b', 'c', 'a']);
    expect(ranking.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it('keeps the order of the list for equal votes (story points do not matter), and counts missing or impossible votes as 0', () => {
    const items = [item('a', 'A', 100), item('b', 'B', 1), item('c', 'C', 1)];
    expect(rankItems(items, { a: 2, b: 2, c: 2 }).map((r) => r.itemId)).toEqual(['a', 'b', 'c']);

    // "a" has an impossible number (-3), "b" has no entry at all
    const ranking = rankItems(items, { a: -3, c: 2 });
    expect(ranking.map((r) => r.votes)).toEqual([2, 0, 0]);
    expect(ranking[0].itemId).toBe('c');
  });
});
