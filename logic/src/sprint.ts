// Builds the sprint backlog from the ranking, the dependencies and the capacity.
//
// The rule: go down the ranking. For each item, find the prerequisites (direct and indirect)
// that are not in the sprint yet. If the item plus those prerequisites fit in the remaining
// capacity, add them all, prerequisites first. If they do not fit, SKIP the item and carry on
// with the next one. (An older version of the rule said "stop" instead of "skip", but that
// would select nothing in the worked example.)
import { buildGraph, isInLoop, joinNames, type Graph } from './graph';
import { rankItems, votesOf } from './rank';
import type { BacklogItem, RankedItem, SelectedItem, SkippedItem, SprintPlan, VoteCounts } from './types';

export interface SelectSprintInput {
  items: BacklogItem[];
  votes: VoteCounts;
  capacity: number; // story points that fit in the sprint
}

// Format helpers for human-readable reason messages.

function pointsText(count: number): string {
  if (count === 1) {
    return `${count} point`;
  }
  return `${count} points`;
}

function votesText(count: number): string {
  if (count === 1) {
    return `${count} vote`;
  }
  return `${count} votes`;
}

function quoted(item: BacklogItem): string {
  return `"${item.title}"`;
}

// Capacity and story points must be numbers that are zero or more.
function checkNumbers(items: BacklogItem[], capacity: number): void {
  if (!Number.isFinite(capacity) || capacity < 0) {
    throw new RangeError('Sprint capacity must be a number that is zero or more.');
  }

  for (const item of items) {
    if (!Number.isFinite(item.storyPoints) || item.storyPoints < 0) {
      throw new RangeError(`Story points of item "${item.id}" must be a number that is zero or more.`);
    }
  }
}

// ---- Finding out why an item can never be built ----

// Returns the reason an item can never be built (a loop or a missing dependency), or null if it can.
function findDependencyProblem(graph: Graph, item: BacklogItem): Pick<SkippedItem, 'reason' | 'detail'> | null {
  // The item depends on itself.
  const directDependencies = graph.deps.get(item.id)!;
  if (directDependencies.includes(item.id)) {
    return {
      reason: 'CIRCULAR_DEPENDENCY',
      detail: `Skipped: ${quoted(item)} depends on itself, so it can never be built.`,
    };
  }

  // The item is part of a loop.
  if (isInLoop(graph, item.id)) {
    return {
      reason: 'CIRCULAR_DEPENDENCY',
      detail: `Skipped: ${quoted(item)} is part of a circular dependency, so there is no valid build order.`,
    };
  }

  // The item needs another item that is part of a loop.
  const reachableItemIds = graph.reach.get(item.id)!;
  let itemInALoop: BacklogItem | undefined = undefined;
  for (const other of graph.items) {
    if (reachableItemIds.has(other.id) && isInLoop(graph, other.id)) {
      itemInALoop = other;
      break;
    }
  }
  if (itemInALoop) {
    return {
      reason: 'CIRCULAR_DEPENDENCY',
      detail: `Skipped: ${quoted(item)} needs ${quoted(itemInALoop)}, which is part of a circular dependency.`,
    };
  }

  // The item needs something that is not among the candidates.
  const missingIds = Array.from(graph.missing.get(item.id)!);
  if (missingIds.length > 0) {
    const names = missingIds.map((id) => `"${id}"`);
    let verb = 'are';
    if (missingIds.length === 1) {
      verb = 'is';
    }
    return {
      reason: 'MISSING_DEPENDENCY',
      detail: `Skipped: ${quoted(item)} depends, directly or through other items, on ${joinNames(names)}, which ${verb} not among the candidates of this proposal.`,
    };
  }

  return null;
}

// Returns the item together with the prerequisites that are not selected yet,
// in build order: the prerequisites come first, the item itself comes last.
function findGroupToAdd(graph: Graph, item: BacklogItem, alreadySelected: Set<string>): BacklogItem[] {
  const buildOrder: BacklogItem[] = [];
  const visited = new Set<string>();

  // Goes down to the prerequisites first, then adds the item itself.
  function visit(current: BacklogItem): void {
    if (visited.has(current.id) || alreadySelected.has(current.id)) {
      return;
    }
    visited.add(current.id);

    for (const dependencyId of graph.deps.get(current.id)!) {
      visit(graph.byId.get(dependencyId)!);
    }
    buildOrder.push(current);
  }

  visit(item);
  return buildOrder;
}

// ---- The main function ----

export function selectSprint(input: SelectSprintInput): SprintPlan {
  const items = input.items;
  const votes = input.votes;
  const capacity = input.capacity;

  checkNumbers(items, capacity);

  const graph = buildGraph(items);
  const ranking = rankItems(graph.items, votes);

  // Find the rank entry of an item by its id.
  const rankedItemById = new Map<string, RankedItem>();
  for (const ranked of ranking) {
    rankedItemById.set(ranked.itemId, ranked);
  }

  const chosenItems: BacklogItem[] = []; // the sprint, in build order
  const chosenIds = new Set<string>();
  const prerequisitesAddedWith = new Map<string, string[]>(); // item id -> titles of the prerequisites added together with it
  const skippedItems: SkippedItem[] = [];
  let pointsUsed = 0;

  function skip(item: BacklogItem, reason: SkippedItem['reason'], detail: string): void {
    skippedItems.push({
      itemId: item.id,
      title: item.title,
      storyPoints: item.storyPoints,
      reason: reason,
      detail: detail,
    });
  }

  // Go down the ranking, best item first.
  for (const ranked of ranking) {
    // Already added as a prerequisite of a better item.
    if (chosenIds.has(ranked.itemId)) {
      continue;
    }

    const item = graph.byId.get(ranked.itemId)!;

    // Can the item be built at all?
    const problem = findDependencyProblem(graph, item);
    if (problem) {
      skip(item, problem.reason, problem.detail);
      continue;
    }

    // An item nobody voted for is not added by itself (only as a prerequisite of another item).
    if (ranked.votes === 0) {
      skip(item, 'NO_VOTES', `Skipped: nobody voted for ${quoted(item)} and no selected item needs it.`);
      continue;
    }

    // Bigger than the whole sprint.
    if (item.storyPoints > capacity) {
      skip(
        item,
        'TOO_LARGE',
        `Skipped: ${quoted(item)} is ${pointsText(item.storyPoints)}, which is more than the whole sprint capacity of ${pointsText(capacity)}.`,
      );
      continue;
    }

    // The item plus the prerequisites that are not in the sprint yet.
    const group = findGroupToAdd(graph, item, chosenIds);
    const prerequisites = group.filter((groupItem) => groupItem.id !== item.id);

    let cost = 0;
    for (const groupItem of group) {
      cost += groupItem.storyPoints;
    }
    const pointsLeft = capacity - pointsUsed;

    // Does not fit: skip it and try the next item in the ranking.
    if (cost > pointsLeft) {
      let prerequisitesText = '';
      if (prerequisites.length > 0) {
        prerequisitesText = ` and its missing prerequisites (${joinNames(prerequisites.map(quoted))})`;
      }
      skip(
        item,
        'DOES_NOT_FIT',
        `Skipped: ${quoted(item)} has ${votesText(ranked.votes)} (rank ${ranked.rank}), but adding it${prerequisitesText} needs ${pointsText(cost)} and only ${pointsLeft} of the ${capacity} points were left. The next item in the ranking was tried instead.`,
      );
      continue;
    }

    // It fits: add the whole group (prerequisites first).
    for (const groupItem of group) {
      chosenItems.push(groupItem);
      chosenIds.add(groupItem.id);
    }
    if (prerequisites.length > 0) {
      prerequisitesAddedWith.set(item.id, prerequisites.map((prerequisite) => prerequisite.title));
    }
    pointsUsed += cost;
  }

  // ---- Describe every selected item ----

  const selected: SelectedItem[] = [];

  for (let index = 0; index < chosenItems.length; index++) {
    const item = chosenItems[index];
    const itemVotes = votesOf(votes, item.id);

    // The selected items that need this item.
    const requiredBy: string[] = [];
    for (const other of chosenItems) {
      if (graph.deps.get(other.id)!.includes(item.id)) {
        requiredBy.push(other.id);
      }
    }

    const common = {
      itemId: item.id,
      title: item.title,
      storyPoints: item.storyPoints,
      requiredBy: requiredBy,
      order: index + 1,
    };

    if (itemVotes > 0) {
      // The item is in the sprint because people voted for it.
      let prerequisitesSentence = '';
      const prerequisiteTitles = prerequisitesAddedWith.get(item.id);
      if (prerequisiteTitles) {
        const quotedTitles = prerequisiteTitles.map((title) => `"${title}"`);
        prerequisitesSentence = ` Its prerequisites (${joinNames(quotedTitles)}) were added with it.`;
      }
      const rank = rankedItemById.get(item.id)!.rank;

      selected.push({
        ...common,
        reason: 'VOTED',
        detail: `Selected: ${quoted(item)} has ${votesText(itemVotes)} (rank ${rank}) and uses ${pointsText(item.storyPoints)}.${prerequisitesSentence}`,
      });
    } else {
      // The item got no votes. It is in the sprint because other selected items need it.
      const neededByTitles: string[] = [];
      for (const other of chosenItems) {
        if (requiredBy.includes(other.id)) {
          neededByTitles.push(quoted(other));
        }
      }
      let verb = 'need';
      if (neededByTitles.length === 1) {
        verb = 'needs';
      }

      selected.push({
        ...common,
        reason: 'REQUIRED_BY_OTHER',
        detail: `Added because ${joinNames(neededByTitles)} ${verb} it first. It got no votes itself and uses ${pointsText(item.storyPoints)}.`,
      });
    }
  }

  return {
    capacity: capacity,
    totalPoints: pointsUsed,
    remaining: capacity - pointsUsed,
    ranking: ranking,
    selected: selected,
    skipped: skippedItems,
  };
}
