import { describe, expect, it } from 'vitest';
import { validateDependencies } from '../src';
import { item } from './helpers';

describe('validateDependencies', () => {
  it('reports nothing for a clean project', () => {
    expect(validateDependencies([item('a', 1), item('b', 1, ['a']), item('c', 1, ['a', 'b'])])).toEqual([]);
    expect(validateDependencies([])).toEqual([]);
  });
  it('reports a self dependency', () => {
    const issues = validateDependencies([item('a', 1, ['a'])]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ type: 'SELF', itemIds: ['a'] });
    expect(issues[0].message).toContain('depends on itself');
  });
  it('reports a missing dependency with the item and the missing id', () => {
    const issues = validateDependencies([item('a', 1, ['ghost'])]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ type: 'MISSING', itemIds: ['a', 'ghost'] });
  });
  it('reports a two-item loop once', () => {
    const issues = validateDependencies([item('a', 1, ['b']), item('b', 1, ['a'])]);
    expect(issues).toHaveLength(1);
    expect(issues[0].type).toBe('CIRCULAR');
    expect([...issues[0].itemIds].sort()).toEqual(['a', 'b']);
  });
  it('reports a longer loop once and does not include items outside it', () => {
    const issues = validateDependencies([item('a', 1, ['b']), item('b', 1, ['c']), item('c', 1, ['a']), item('d', 1, ['a'])]);
    const loops = issues.filter((i) => i.type === 'CIRCULAR');
    expect(loops).toHaveLength(1);
    expect([...loops[0].itemIds].sort()).toEqual(['a', 'b', 'c']);
  });
  it('reports two separate loops separately', () => {
    const issues = validateDependencies([item('a', 1, ['b']), item('b', 1, ['a']), item('c', 1, ['d']), item('d', 1, ['c'])]);
    expect(issues.filter((i) => i.type === 'CIRCULAR')).toHaveLength(2);
  });
  it('does not call a diamond a loop', () => {
    const items = [item('a', 1), item('b', 1, ['a']), item('c', 1, ['a']), item('d', 1, ['b', 'c'])];
    expect(validateDependencies(items)).toEqual([]);
  });
  it('can report several kinds of problem together', () => {
    const issues = validateDependencies([item('a', 1, ['a', 'ghost']), item('b', 1, ['c']), item('c', 1, ['b'])]);
    expect(issues.map((i) => i.type).sort()).toEqual(['CIRCULAR', 'MISSING', 'SELF']);
  });
  it('ignores repeated dependency ids and repeated item ids', () => {
    expect(validateDependencies([item('a', 1), item('b', 1, ['a', 'a']), item('b', 1, ['zzz'])])).toEqual([]);
  });
});
