// Hand-written examples. Each one has an exact expected result.
import { describe, expect, it } from 'vitest';
import { selectSprint, type BacklogItem } from '../src';
import { item } from './helpers';

const ids = (list: { itemId: string }[]) => list.map((x) => x.itemId);
const reasons = (list: { itemId: string; reason: string }[]) => Object.fromEntries(list.map((x) => [x.itemId, x.reason]));

describe('selectSprint: simple cases', () => {
  it('selects everything when it fits exactly', () => {
    const plan = selectSprint({ items: [item('a', 5), item('b', 5)], votes: { a: 2, b: 1 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['a', 'b']);
    expect(plan.totalPoints).toBe(10);
    expect(plan.remaining).toBe(0);
    expect(plan.skipped).toEqual([]);
  });

  it('skips an item bigger than the whole sprint as TOO_LARGE and carries on', () => {
    const plan = selectSprint({ items: [item('big', 15), item('small', 3)], votes: { big: 5, small: 2 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['small']);
    expect(reasons(plan.skipped)).toEqual({ big: 'TOO_LARGE' });
    expect(plan.skipped[0].detail).toContain('more than the whole sprint capacity');
  });

  it('skips an item that does not fit and still takes a smaller one further down', () => {
    const items = [item('a', 8), item('b', 5), item('c', 2)];
    const plan = selectSprint({ items, votes: { a: 5, b: 4, c: 3 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['a', 'c']);
    expect(reasons(plan.skipped)).toEqual({ b: 'DOES_NOT_FIT' });
    expect(plan.totalPoints).toBe(10);
  });

  it('breaks a tie by candidate order and ignores story points', () => {
    const plan = selectSprint({ items: [item('a', 13), item('b', 1), item('c', 5)], votes: { a: 2, b: 2, c: 2 }, capacity: 14 });
    expect(ids(plan.ranking)).toEqual(['a', 'b', 'c']);
    expect(ids(plan.selected)).toEqual(['a', 'b']);
    expect(reasons(plan.skipped)).toEqual({ c: 'DOES_NOT_FIT' });
  });

  it('selects nothing when every item has zero votes', () => {
    const plan = selectSprint({ items: [item('a', 1), item('b', 2)], votes: { a: 0, b: 0 }, capacity: 20 });
    expect(plan.selected).toEqual([]);
    expect(reasons(plan.skipped)).toEqual({ a: 'NO_VOTES', b: 'NO_VOTES' });
    expect(plan.totalPoints).toBe(0);
    expect(plan.remaining).toBe(20);
  });

  it('treats a vote table with missing entries as zero votes', () => {
    const plan = selectSprint({ items: [item('a', 1), item('b', 2)], votes: { b: 1 }, capacity: 20 });
    expect(ids(plan.selected)).toEqual(['b']);
    expect(reasons(plan.skipped)).toEqual({ a: 'NO_VOTES' });
  });

  it('returns an empty plan for an empty proposal', () => {
    const plan = selectSprint({ items: [], votes: {}, capacity: 20 });
    expect(plan).toEqual({ capacity: 20, totalPoints: 0, remaining: 20, ranking: [], selected: [], skipped: [] });
  });

  it('with capacity 0 selects nothing and marks voted items TOO_LARGE', () => {
    const plan = selectSprint({ items: [item('a', 1)], votes: { a: 3 }, capacity: 0 });
    expect(plan.selected).toEqual([]);
    expect(reasons(plan.skipped)).toEqual({ a: 'TOO_LARGE' });
  });

  it('can select a zero-point item with capacity 0', () => {
    const plan = selectSprint({ items: [item('a', 0)], votes: { a: 1 }, capacity: 0 });
    expect(ids(plan.selected)).toEqual(['a']);
  });

  it('throws on a negative capacity or negative story points', () => {
    expect(() => selectSprint({ items: [], votes: {}, capacity: -1 })).toThrow(RangeError);
    expect(() => selectSprint({ items: [item('a', -2)], votes: {}, capacity: 5 })).toThrow(RangeError);
    expect(() => selectSprint({ items: [], votes: {}, capacity: Number.NaN })).toThrow(RangeError);
  });

  it('does not change its input', () => {
    const input = { items: [item('a', 3, ['b']), item('b', 2)], votes: { a: 1 }, capacity: 10 };
    const copy = JSON.parse(JSON.stringify(input));
    selectSprint(input);
    expect(input).toEqual(copy);
  });

  it('ignores a repeated item id after the first one', () => {
    const plan = selectSprint({ items: [item('a', 3, [], 'First'), item('a', 9, [], 'Second')], votes: { a: 1 }, capacity: 10 });
    expect(plan.selected).toHaveLength(1);
    expect(plan.selected[0].title).toBe('First');
    expect(plan.totalPoints).toBe(3);
  });

  it('gives every item a plain-English detail sentence', () => {
    const plan = selectSprint({ items: [item('a', 5, ['b']), item('b', 20), item('c', 1)], votes: { a: 2 }, capacity: 10 });
    for (const entry of [...plan.selected, ...plan.skipped]) expect(entry.detail.length).toBeGreaterThan(10);
  });
});

describe('selectSprint: dependencies', () => {
  it('adds a zero-vote prerequisite before the item that needs it', () => {
    const plan = selectSprint({ items: [item('app', 5, ['lib']), item('lib', 3)], votes: { app: 2, lib: 0 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['lib', 'app']);
    expect(plan.selected[0]).toMatchObject({ reason: 'REQUIRED_BY_OTHER', requiredBy: ['app'], order: 1 });
    expect(plan.selected[1]).toMatchObject({ reason: 'VOTED', requiredBy: [], order: 2 });
    expect(plan.totalPoints).toBe(8);
  });

  it('does not count an item twice when it was already added as a prerequisite', () => {
    // b needs a. b ranks first and pulls a in. a is also voted, so it is VOTED but charged only once.
    const plan = selectSprint({ items: [item('a', 3), item('b', 5, ['a'])], votes: { a: 1, b: 3 }, capacity: 8 });
    expect(ids(plan.selected)).toEqual(['a', 'b']);
    expect(plan.selected[0]).toMatchObject({ reason: 'VOTED', requiredBy: ['b'] });
    expect(plan.totalPoints).toBe(8);
    expect(plan.skipped).toEqual([]);
  });

  it('skips an item when its prerequisites make it too big, then continues', () => {
    const items = [item('base', 6), item('top', 6, ['base']), item('extra', 3)];
    const plan = selectSprint({ items, votes: { top: 5, extra: 1 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['extra']);
    expect(reasons(plan.skipped)).toEqual({ top: 'DOES_NOT_FIT', base: 'NO_VOTES' });
    expect(plan.skipped.find((s) => s.itemId === 'top')!.detail).toContain('needs 12 points');
  });

  it('puts prerequisites first in a chain', () => {
    const items = [item('c', 1, ['b']), item('b', 1, ['a']), item('a', 1)];
    const plan = selectSprint({ items, votes: { c: 1 }, capacity: 5 });
    expect(ids(plan.selected)).toEqual(['a', 'b', 'c']);
    expect(plan.selected.map((s) => s.order)).toEqual([1, 2, 3]);
    expect(plan.selected.map((s) => s.reason)).toEqual(['REQUIRED_BY_OTHER', 'REQUIRED_BY_OTHER', 'VOTED']);
  });

  it('handles diamond-shaped dependencies and charges the shared item once', () => {
    //      d
    //     / \
    //    b   c
    //     \ /
    //      a
    const items = [item('d', 2, ['b', 'c']), item('b', 3, ['a']), item('c', 4, ['a']), item('a', 1)];
    const plan = selectSprint({ items, votes: { d: 1 }, capacity: 10 });
    expect(plan.totalPoints).toBe(10);
    const order = ids(plan.selected);
    expect(order).toHaveLength(4);
    expect(order[0]).toBe('a');
    expect(order[3]).toBe('d');
    expect(plan.selected.find((s) => s.itemId === 'a')!.requiredBy.sort()).toEqual(['b', 'c']);
  });

  it('skips the diamond when the shared item pushes it over capacity', () => {
    const items = [item('d', 2, ['b', 'c']), item('b', 3, ['a']), item('c', 4, ['a']), item('a', 1)];
    const plan = selectSprint({ items, votes: { d: 1 }, capacity: 9 });
    expect(plan.selected).toEqual([]);
    expect(plan.skipped.find((s) => s.itemId === 'd')!.reason).toBe('DOES_NOT_FIT');
  });

  it('skips items in a circular dependency and items that need them, but keeps the rest', () => {
    const items = [item('a', 1, ['b']), item('b', 1, ['a']), item('c', 1, ['a']), item('d', 1)];
    const plan = selectSprint({ items, votes: { a: 4, b: 3, c: 2, d: 1 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['d']);
    expect(reasons(plan.skipped)).toEqual({ a: 'CIRCULAR_DEPENDENCY', b: 'CIRCULAR_DEPENDENCY', c: 'CIRCULAR_DEPENDENCY' });
    expect(plan.skipped.find((s) => s.itemId === 'c')!.detail).toContain('circular');
  });

  it('skips an item that depends on itself', () => {
    const plan = selectSprint({ items: [item('a', 1, ['a']), item('b', 1)], votes: { a: 2, b: 1 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['b']);
    expect(plan.skipped[0]).toMatchObject({ itemId: 'a', reason: 'CIRCULAR_DEPENDENCY' });
    expect(plan.skipped[0].detail).toContain('depends on itself');
  });

  it('skips an item with a missing dependency, and items that depend on it', () => {
    const items = [item('a', 1, ['ghost']), item('b', 1, ['a']), item('c', 1)];
    const plan = selectSprint({ items, votes: { a: 3, b: 2, c: 1 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['c']);
    expect(reasons(plan.skipped)).toEqual({ a: 'MISSING_DEPENDENCY', b: 'MISSING_DEPENDENCY' });
    expect(plan.skipped[0].detail).toContain('"ghost"');
  });

  it('lists several missing dependencies in one sentence', () => {
    const plan = selectSprint({ items: [item('a', 1, ['x', 'y'])], votes: { a: 1 }, capacity: 10 });
    expect(plan.skipped[0].detail).toContain('"x" and "y"');
    expect(plan.skipped[0].detail).toContain('are not among');
  });

  it('reports the dependency problem even when the broken item has no votes', () => {
    const plan = selectSprint({ items: [item('a', 1, ['ghost'])], votes: {}, capacity: 10 });
    expect(plan.skipped[0].reason).toBe('MISSING_DEPENDENCY');
  });

  it('never selects an item whose prerequisite alone is larger than the sprint', () => {
    const items = [item('huge', 30), item('top', 1, ['huge'])];
    const plan = selectSprint({ items, votes: { top: 5 }, capacity: 20 });
    expect(plan.selected).toEqual([]);
    expect(plan.skipped.find((s) => s.itemId === 'top')!.reason).toBe('DOES_NOT_FIT');
  });

  it('repeated dependency ids are harmless', () => {
    const plan = selectSprint({ items: [item('a', 1), item('b', 1, ['a', 'a'])], votes: { b: 1 }, capacity: 5 });
    expect(ids(plan.selected)).toEqual(['a', 'b']);
    expect(plan.selected[0].requiredBy).toEqual(['b']);
  });
});

describe('selectSprint: skipped list', () => {
  it('lists skipped items in ranking order', () => {
    const items = [item('a', 9), item('b', 9), item('c', 9), item('d', 9)];
    const plan = selectSprint({ items, votes: { a: 1, b: 4, c: 3, d: 2 }, capacity: 10 });
    expect(ids(plan.selected)).toEqual(['b']);
    expect(ids(plan.skipped)).toEqual(['c', 'd', 'a']);
  });
});

describe('selectSprint: loose input', () => {
  it('treats an item with no dependsOn list as having no dependencies', () => {
    const loose = { id: 'a', title: 'A', storyPoints: 2 } as unknown as BacklogItem;
    const plan = selectSprint({ items: [loose], votes: { a: 1 }, capacity: 5 });
    expect(ids(plan.selected)).toEqual(['a']);
  });
});
