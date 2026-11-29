import { describe, expect, it } from 'vitest';
import { countsAsList, isoToUnix, localInputToIso, shortHex, unixToIso, unixToLocalInput } from './format';

describe('format helpers', () => {
  it('shortens long hex values', () => {
    expect(shortHex('0x1234567890abcdef1234567890abcdef12345678', 6, 4)).toBe('0x1234...5678');
    expect(shortHex('0x12')).toBe('0x12');
    expect(shortHex(null)).toBe('');
  });
  it('converts between ISO and unix seconds', () => {
    expect(isoToUnix('2026-01-01T00:00:00.000Z')).toBe(1767225600);
    expect(unixToIso(1767225600)).toBe('2026-01-01T00:00:00.000Z');
  });
  it('round-trips the local datetime input value', () => {
    const value = unixToLocalInput(1767225600);
    expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(isoToUnix(localInputToIso(value))).toBe(1767225600);
  });
  it('reads counts as a list or as an object', () => {
    const candidates = [{ itemId: 'a' }, { itemId: 'b' }];
    expect(countsAsList([2, 1], candidates)).toEqual([2, 1]);
    expect(countsAsList({ b: 5, a: 1 }, candidates)).toEqual([1, 5]);
    expect(countsAsList(null, candidates)).toBeNull();
  });
});
