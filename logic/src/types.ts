// Types of the @sprintballot/logic package. They match shared/logic-types.ts exactly.

// One backlog item.
export interface BacklogItem {
  id: string;
  title: string;
  storyPoints: number;
  dependsOn: string[]; // ids of the items that must be built first
}

// How many votes each item got: item id -> number of votes.
export type VoteCounts = Record<string, number>;

// An item in the ranking (most votes first).
export interface RankedItem {
  itemId: string;
  title: string;
  storyPoints: number;
  votes: number;
  rank: number; // starts at 1
}

// Why an item is in the sprint.
//   VOTED             the item got votes
//   REQUIRED_BY_OTHER it got no votes, but another selected item needs it
export type SelectionReason = 'VOTED' | 'REQUIRED_BY_OTHER';

// An item that was put into the sprint.
export interface SelectedItem {
  itemId: string;
  title: string;
  storyPoints: number;
  reason: SelectionReason;
  requiredBy: string[]; // ids of selected items that need this item (may be empty)
  order: number; // build order, starts at 1. Prerequisites always come before the items that need them.
  detail: string; // a plain-English sentence for the results page
}

// Why an item was NOT put into the sprint.
export type SkipReason = 'DOES_NOT_FIT' | 'TOO_LARGE' | 'NO_VOTES' | 'CIRCULAR_DEPENDENCY' | 'MISSING_DEPENDENCY';

// An item that was left out of the sprint.
export interface SkippedItem {
  itemId: string;
  title: string;
  storyPoints: number;
  reason: SkipReason;
  detail: string;
}

// The finished sprint plan.
export interface SprintPlan {
  capacity: number;
  totalPoints: number; // story points used
  remaining: number; // story points left
  ranking: RankedItem[];
  selected: SelectedItem[];
  skipped: SkippedItem[];
}

// A problem found in the dependencies of a list of items.
//   SELF     an item depends on itself
//   MISSING  an item depends on an id that is not in the list
//   CIRCULAR items depend on each other in a loop
export interface DependencyIssue {
  type: 'CIRCULAR' | 'MISSING' | 'SELF';
  itemIds: string[];
  message: string;
}
