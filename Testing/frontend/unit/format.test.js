// Unit tests for lib/format.ts
// These are the small helper functions that turn raw values (long hashes, seconds, dates)
// into text that people can read. Each test gives a function some inputs and checks the answers.

import { shortHex, formatDuration, isoToUnix, unixToIso, countsAsList } from '@/lib/format';

describe('format helpers', () => {
  it('shortens a long wallet address and leaves short or empty values alone', () => {
    // We keep the first 6 and the last 4 characters.
    expect(shortHex('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234...5678');
    expect(shortHex('0x1234')).toBe('0x1234');
    expect(shortHex(null)).toBe('');
  });

  it('shows a time in the right unit and never a negative time', () => {
    expect(formatDuration(30)).toBe('30 seconds');
    expect(formatDuration(7200)).toBe('2 hours');
    expect(formatDuration(-5)).toBe('0 seconds');
  });

  it('turns dates into unix seconds and back without losing anything', () => {
    expect(unixToIso(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(isoToUnix('1970-01-01T00:01:00Z')).toBe(60);
    expect(isoToUnix(unixToIso(1800000000))).toBe(1800000000);
  });

  it('puts the votes of each item in the order of the candidates', () => {
    const candidates = [{ itemId: 'a' }, { itemId: 'b' }, { itemId: 'c' }];

    // Item "b" has no entry, so it counts as 0 votes.
    expect(countsAsList({ c: 2, a: 5 }, candidates)).toEqual([5, 0, 2]);
    expect(countsAsList(null, candidates)).toBe(null);
  });
});
