// Counting votes. One ballot gives one vote to each item it selected.
import type { VoteCounts } from './types';

// ballots = for each voter, the list of item ids they selected.
// Unknown ids are ignored, and an id repeated inside one ballot counts only once.
export function tallyBallots(candidateIds: string[], ballots: string[][]): VoteCounts {
  // Start with zero votes for every candidate.
  const counts: VoteCounts = {};
  for (const id of candidateIds) {
    counts[id] = 0;
  }

  for (const ballot of ballots) {
    const idsOnThisBallot = new Set(ballot); // a Set removes repeated ids
    for (const id of idsOnThisBallot) {
      const isACandidate = Object.prototype.hasOwnProperty.call(counts, id);
      if (isACandidate) {
        counts[id] += 1;
      }
    }
  }

  return counts;
}

// The smart contract returns the counts by candidate position: counts[0] belongs to candidateIds[0], and so on.
// A bigint is accepted because ethers version 6 returns bigint numbers.
export function votesFromContractCounts(candidateIds: string[], counts: ReadonlyArray<number | bigint>): VoteCounts {
  if (candidateIds.length !== counts.length) {
    throw new RangeError(`Expected ${candidateIds.length} counts but received ${counts.length}.`);
  }

  const votes: VoteCounts = {};
  for (let position = 0; position < candidateIds.length; position++) {
    const id = candidateIds[position];
    // If the same id is listed twice, the first one wins.
    if (!Object.prototype.hasOwnProperty.call(votes, id)) {
      votes[id] = Number(counts[position]);
    }
  }
  return votes;
}
