// Ranking: the item with the most votes comes first. When votes are equal, the order of the
// candidate list decides. Story points are never looked at here.
import { uniqueItems } from './graph';
import type { BacklogItem, RankedItem, VoteCounts } from './types';

// Returns an item's vote count, defaulting to 0 for missing or invalid numbers.
export function votesOf(votes: VoteCounts, id: string): number {
  let count = 0;
  if (Object.prototype.hasOwnProperty.call(votes, id)) {
    count = votes[id];
  }

  if (Number.isFinite(count) && count > 0) {
    return count;
  }
  return 0;
}

export function rankItems(items: BacklogItem[], votes: VoteCounts): RankedItem[] {
  // Remember each item's place in the original list, to break ties.
  const entries = uniqueItems(items).map((item, position) => {
    return { item: item, position: position, votes: votesOf(votes, item.id) };
  });

  // Sort: more votes first. If the votes are equal, the earlier place in the list comes first.
  entries.sort((first, second) => {
    if (first.votes !== second.votes) {
      return second.votes - first.votes;
    }
    return first.position - second.position;
  });

  return entries.map((entry, index) => {
    return {
      itemId: entry.item.id,
      title: entry.item.title,
      storyPoints: entry.item.storyPoints,
      votes: entry.votes,
      rank: index + 1,
    };
  });
}
