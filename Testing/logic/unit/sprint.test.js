// Unit tests for sprint.ts: choosing which items go into the sprint.
//
// The rules, in simple words:
//   1. Go down the ranking, the item with the most votes first.
//   2. An item needs its prerequisites (the items it depends on). They are added first and cost story points too.
//   3. If an item (with its missing prerequisites) does not fit in the capacity that is left, SKIP it
//      and try the next one. Do not stop.
//   4. Never go over the capacity.
//   5. Items that can never be built (loops, missing dependencies) are skipped.

import { selectSprint } from '../../../logic/src/index';
import { item } from '../helpers.js';

// Easy ways to read the answer.
const selectedIds = (plan) => plan.selected.map((s) => s.itemId);
const skipReason = (plan, id) => plan.skipped.find((s) => s.itemId === id).reason;

describe('selectSprint', () => {
  it('takes the items with the most votes until the capacity is full, and never goes over', () => {
    // A (5 points), B (3), C (8). Capacity 10. Votes: A 3, B 2, C 1.
    const items = [item('a', 'A', 5), item('b', 'B', 3), item('c', 'C', 8)];

    const plan = selectSprint({ items, votes: { a: 3, b: 2, c: 1 }, capacity: 10 });

    // A and B fit (5 + 3 = 8). C needs 8 points, but only 2 are left.
    expect(selectedIds(plan)).toEqual(['a', 'b']);
    expect(plan.totalPoints).toBe(8);
    expect(plan.remaining).toBe(2);
    expect(skipReason(plan, 'c')).toBe('DOES_NOT_FIT');
  });

  it('skips an item that does not fit and tries the next one (it does not stop)', () => {
    // first (6 points) fits. second (8) does not fit in the 4 that are left. third (3) does.
    const items = [item('first', 'First', 6), item('second', 'Second', 8), item('third', 'Third', 3)];

    const plan = selectSprint({ items, votes: { first: 5, second: 4, third: 3 }, capacity: 10 });

    expect(selectedIds(plan)).toEqual(['first', 'third']);

    // Items that nobody voted for or that are bigger than the whole sprint are skipped too.
    const other = selectSprint({ items: [item('big', 'Big', 15), item('ignored', 'Ignored', 2), item('ok', 'Ok', 2)], votes: { big: 9, ok: 1 }, capacity: 10 });
    expect(selectedIds(other)).toEqual(['ok']);
    expect(skipReason(other, 'big')).toBe('TOO_LARGE');
    expect(skipReason(other, 'ignored')).toBe('NO_VOTES');
  });

  it('adds the prerequisites first, even when they got no votes, and counts their points once', () => {
    // Login and Search both need Registration (2 points). Registration got no votes itself.
    const items = [item('reg', 'Registration', 2), item('login', 'Login', 3, ['reg']), item('search', 'Search', 3, ['reg'])];

    const plan = selectSprint({ items, votes: { login: 4, search: 2 }, capacity: 10 });

    // Registration comes first in the build order and is paid only once: 2 + 3 + 3 = 8.
    expect(selectedIds(plan)).toEqual(['reg', 'login', 'search']);
    expect(plan.selected[0].reason).toBe('REQUIRED_BY_OTHER');
    expect(plan.totalPoints).toBe(8);
  });

  it('does not select an item when it fits only without its prerequisites', () => {
    // Login (3 points) fits in capacity 4 on its own, but with Registration (2 points) it needs 5.
    const items = [item('reg', 'Registration', 2), item('login', 'Login', 3, ['reg'])];

    const plan = selectSprint({ items, votes: { login: 3 }, capacity: 4 });

    expect(plan.selected).toEqual([]);
    expect(skipReason(plan, 'login')).toBe('DOES_NOT_FIT');
  });

  it('skips items that can never be built (loops, items that need something missing) and refuses bad numbers', () => {
    expect(() => selectSprint({ items: [], votes: {}, capacity: -1 })).toThrow(RangeError);
    expect(() => selectSprint({ items: [item('a', 'A', NaN)], votes: { a: 1 }, capacity: 10 })).toThrow(RangeError);

    // A and B need each other. C needs A. M needs a ghost. D is fine.
    const items = [item('a', 'A', 1, ['b']), item('b', 'B', 1, ['a']), item('c', 'C', 1, ['a']), item('m', 'M', 1, ['ghost']), item('d', 'D', 1)];

    const plan = selectSprint({ items, votes: { a: 5, b: 5, c: 3, m: 2, d: 1 }, capacity: 20 });

    expect(selectedIds(plan)).toEqual(['d']);
    expect(skipReason(plan, 'c')).toBe('CIRCULAR_DEPENDENCY');
    expect(skipReason(plan, 'm')).toBe('MISSING_DEPENDENCY');
  });
});
