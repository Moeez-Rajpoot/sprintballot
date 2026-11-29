// Unit tests for validate.ts: checking the dependency links between items.
// Three kinds of problem can be found:
//   SELF      an item depends on itself
//   MISSING   an item depends on something that is not in the list
//   CIRCULAR  items depend on each other in a loop (A needs B, and B needs A)

import { validateDependencies } from '../../../logic/src/index';
import { item } from '../helpers.js';

describe('validateDependencies', () => {
  it('finds no problem in a normal chain or a diamond, and reports an item that depends on itself or on something missing', () => {
    const chain = [item('a', 'A', 1), item('b', 'B', 1, ['a']), item('c', 'C', 1, ['b'])];
    const diamond = [item('a', 'A', 1), item('b', 'B', 1, ['a']), item('c', 'C', 1, ['a']), item('d', 'D', 1, ['b', 'c'])];
    expect(validateDependencies(chain)).toEqual([]);
    expect(validateDependencies(diamond)).toEqual([]);

    const self = validateDependencies([item('x', 'X', 1, ['x'])]);
    const missing = validateDependencies([item('a', 'A', 1, ['ghost'])]);
    expect(self[0].type).toBe('SELF');
    expect(missing[0].type).toBe('MISSING');
    expect(missing[0].itemIds).toEqual(['a', 'ghost']);
  });

  it('finds a loop, reports it once, and does not count an item that only needs the loop', () => {
    const items = [item('a', 'A', 1, ['b']), item('b', 'B', 1, ['c']), item('c', 'C', 1, ['a']), item('outside', 'Outside', 1, ['a'])];

    const issues = validateDependencies(items);

    expect(issues.length).toBe(1);
    expect(issues[0].type).toBe('CIRCULAR');
    expect(issues[0].itemIds.sort()).toEqual(['a', 'b', 'c']);
  });
});
