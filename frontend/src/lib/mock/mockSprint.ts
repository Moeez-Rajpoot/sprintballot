// Lightweight sprint selection copy for mock mode.
// Production decisions are computed on the backend with @sprintballot/logic.
import type { RankedItem, SelectedItem, SkippedItem } from '../logicTypes';

export interface PlanItem {
  id: string;
  title: string;
  storyPoints: number;
  dependsOn: string[];
}

export interface MockPlan {
  capacity: number;
  totalPoints: number;
  remaining: number;
  ranking: RankedItem[];
  selected: SelectedItem[];
  skipped: SkippedItem[];
}

type DependencyProblem = 'CIRCULAR_DEPENDENCY' | 'MISSING_DEPENDENCY';

// How many votes an item has (0 when there is no entry).
function votesFor(votes: Record<string, number>, itemId: string): number {
  const count = votes[itemId];
  if (count === undefined || count === null) {
    return 0;
  }
  return count;
}

export function planSprint(items: PlanItem[], votes: Record<string, number>, capacity: number): MockPlan {
  // Find an item by its id.
  const itemById = new Map<string, PlanItem>();
  for (const item of items) {
    itemById.set(item.id, item);
  }

  // ---- Ranking: most votes first. Equal votes keep the order of the list. ----
  const entries = items.map((item, index) => {
    return { item: item, index: index };
  });
  entries.sort((first, second) => {
    const votesDifference = votesFor(votes, second.item.id) - votesFor(votes, first.item.id);
    if (votesDifference !== 0) {
      return votesDifference;
    }
    return first.index - second.index;
  });
  const ranking: RankedItem[] = entries.map((entry, position) => {
    return {
      itemId: entry.item.id,
      title: entry.item.title,
      storyPoints: entry.item.storyPoints,
      votes: votesFor(votes, entry.item.id),
      rank: position + 1,
    };
  });

  // Finds the prerequisites of an item that are not chosen yet, deepest first (the item itself is last).
  // It also reports a problem when there is a loop, or when a prerequisite is not in the item list.
  function findMissingPrerequisites(startId: string, chosen: Set<string>) {
    const list: string[] = [];
    const beingVisited = new Set<string>();
    let problem: DependencyProblem | undefined = undefined;

    function visit(id: string) {
      const item = itemById.get(id);
      if (!item) {
        if (problem === undefined) {
          problem = 'MISSING_DEPENDENCY';
        }
        return;
      }
      if (beingVisited.has(id)) {
        problem = 'CIRCULAR_DEPENDENCY';
        return;
      }
      if (chosen.has(id) || list.includes(id)) {
        return;
      }

      beingVisited.add(id);
      for (const dependencyId of item.dependsOn) {
        visit(dependencyId);
      }
      beingVisited.delete(id);
      list.push(id);
    }

    visit(startId);
    return { list: list, problem: problem as DependencyProblem | undefined };
  }

  // ---- Fill the sprint, best item first ----
  const chosen = new Set<string>();
  const selected: SelectedItem[] = [];
  const skipped = new Map<string, SkippedItem>(); // item id -> why it was skipped
  let pointsUsed = 0;

  // Remembers that an item was left out of the sprint, and why.
  function skip(ranked: RankedItem, reason: SkippedItem['reason'], detail: string) {
    skipped.set(ranked.itemId, {
      itemId: ranked.itemId,
      title: ranked.title,
      storyPoints: ranked.storyPoints,
      reason: reason,
      detail: detail,
    });
  }

  for (const ranked of ranking) {
    // Already added as a prerequisite, or nobody voted for it (handled at the end).
    if (chosen.has(ranked.itemId) || ranked.votes === 0) {
      continue;
    }

    const { list, problem } = findMissingPrerequisites(ranked.itemId, chosen);

    if (problem === 'CIRCULAR_DEPENDENCY') {
      skip(ranked, 'CIRCULAR_DEPENDENCY', `${ranked.title} is part of a dependency loop, so it cannot be planned.`);
      continue;
    }
    if (problem === 'MISSING_DEPENDENCY') {
      skip(ranked, 'MISSING_DEPENDENCY', `${ranked.title} needs an item that is not part of this proposal.`);
      continue;
    }
    if (ranked.storyPoints > capacity) {
      skip(ranked, 'TOO_LARGE', `${ranked.title} has ${ranked.storyPoints} points, more than the whole sprint (${capacity}).`);
      continue;
    }

    // How many points the item and its missing prerequisites need together.
    let pointsNeeded = 0;
    for (const id of list) {
      pointsNeeded += itemById.get(id)!.storyPoints;
    }
    if (pointsUsed + pointsNeeded > capacity) {
      skip(
        ranked,
        'DOES_NOT_FIT',
        `${ranked.title} and the items it needs add up to ${pointsNeeded} points, but only ${capacity - pointsUsed} points are left.`,
      );
      continue;
    }

    // It fits: add the prerequisites first, then the item.
    for (const id of list) {
      const item = itemById.get(id)!;
      chosen.add(id);
      pointsUsed += item.storyPoints;

      const itemVotes = votesFor(votes, id);
      const isTheRankedItem = id === ranked.itemId;

      let reason: SelectedItem['reason'] = 'REQUIRED_BY_OTHER';
      if (itemVotes > 0) {
        reason = 'VOTED';
      }

      let requiredBy: string[] = [ranked.itemId];
      if (isTheRankedItem) {
        requiredBy = [];
      }

      let detail = `${item.title} is needed first, because ${ranked.title} depends on it.`;
      if (isTheRankedItem) {
        let voteWord = 'votes';
        if (itemVotes === 1) {
          voteWord = 'vote';
        }
        detail = `${item.title} was chosen because it received ${itemVotes} ${voteWord}.`;
      }

      selected.push({
        itemId: id,
        title: item.title,
        storyPoints: item.storyPoints,
        reason: reason,
        requiredBy: requiredBy,
        order: selected.length + 1,
        detail: detail,
      });
    }
  }

  // ---- Items that were not chosen and have no other reason to be skipped: nobody voted for them ----
  for (const ranked of ranking) {
    if (!chosen.has(ranked.itemId) && !skipped.has(ranked.itemId)) {
      skipped.set(ranked.itemId, {
        itemId: ranked.itemId,
        title: ranked.title,
        storyPoints: ranked.storyPoints,
        reason: 'NO_VOTES',
        detail: `${ranked.title} received no votes and nothing in the sprint needs it.`,
      });
    }
  }

  // The skipped items in ranking order.
  const skippedInRankingOrder: SkippedItem[] = [];
  for (const ranked of ranking) {
    const skippedItem = skipped.get(ranked.itemId);
    if (skippedItem) {
      skippedInRankingOrder.push(skippedItem);
    }
  }

  return {
    capacity: capacity,
    totalPoints: pointsUsed,
    remaining: capacity - pointsUsed,
    ranking: ranking,
    selected: selected,
    skipped: skippedInRankingOrder,
  };
}
