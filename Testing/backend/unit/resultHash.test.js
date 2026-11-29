// Unit tests for chain/resultHash.ts
// The smart contract stores a "result hash" of the voting result. The back end recomputes it to prove that
// the numbers it read from the blockchain were not changed. The same numbers must always give the same hash,
// and any change in the numbers must change the hash.

import { computeResultHash } from '../../../backend/src/chain/resultHash';

// Two made-up item references (the contract uses 32-byte values).
const itemA = '0x' + 'aa'.repeat(32);
const itemB = '0x' + 'bb'.repeat(32);

describe('computeResultHash', () => {
  it('gives the same hash for the same numbers, and a different hash when anything changes', () => {
    const original = computeResultHash(1, [itemA, itemB], [3, 1], 4);

    expect(original).toMatch(/^0x[0-9a-f]{64}$/);
    expect(computeResultHash(1, [itemA, itemB], [3, 1], 4)).toBe(original);

    expect(computeResultHash(1, [itemA, itemB], [3, 2], 4)).not.toBe(original); // a vote count
    expect(computeResultHash(2, [itemA, itemB], [3, 1], 4)).not.toBe(original); // the proposal id
    expect(computeResultHash(1, [itemA, itemB], [3, 1], 5)).not.toBe(original); // the number of ballots
    expect(computeResultHash(1, [itemB, itemA], [3, 1], 4)).not.toBe(original); // the order of the items
  });
});
