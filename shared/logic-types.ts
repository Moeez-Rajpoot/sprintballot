// Types and function signatures of the @sprintballot/logic package (pure TypeScript, no database, no blockchain code).
export interface BacklogItem { id: string; title: string; storyPoints: number; dependsOn: string[] }
export type VoteCounts = Record<string, number>; // itemId -> number of votes

export interface RankedItem { itemId: string; title: string; storyPoints: number; votes: number; rank: number } // rank starts at 1

export type SelectionReason = 'VOTED' | 'REQUIRED_BY_OTHER';
export interface SelectedItem {
  itemId: string; title: string; storyPoints: number;
  reason: SelectionReason;          // VOTED if the item has votes, else REQUIRED_BY_OTHER
  requiredBy: string[];             // ids of selected items that need this item (may be empty)
  order: number;                    // build order, starts at 1, prerequisites always before the items that need them
  detail: string;                   // plain-English sentence for the results page
}

export type SkipReason = 'DOES_NOT_FIT' | 'TOO_LARGE' | 'NO_VOTES' | 'CIRCULAR_DEPENDENCY' | 'MISSING_DEPENDENCY';
export interface SkippedItem { itemId: string; title: string; storyPoints: number; reason: SkipReason; detail: string }

export interface SprintPlan {
  capacity: number; totalPoints: number; remaining: number;
  ranking: RankedItem[]; selected: SelectedItem[]; skipped: SkippedItem[];
}
export interface DependencyIssue { type: 'CIRCULAR' | 'MISSING' | 'SELF'; itemIds: string[]; message: string }

// Functions exported from the package:
//   tallyBallots(candidateIds: string[], ballots: string[][]): VoteCounts          // ballots = list of selected item ids per voter
//   votesFromContractCounts(candidateIds: string[], counts: number[]): VoteCounts  // counts[i] belongs to candidateIds[i]
//   rankItems(items: BacklogItem[], votes: VoteCounts): RankedItem[]               // votes desc, ties by position in `items` (candidate order). Story points NEVER affect rank.
//   validateDependencies(items: BacklogItem[]): DependencyIssue[]
//   selectSprint(input: { items: BacklogItem[]; votes: VoteCounts; capacity: number }): SprintPlan
