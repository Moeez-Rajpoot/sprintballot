interface BacklogItem {
    id: string;
    title: string;
    storyPoints: number;
    dependsOn: string[];
}
type VoteCounts = Record<string, number>;
interface RankedItem {
    itemId: string;
    title: string;
    storyPoints: number;
    votes: number;
    rank: number;
}
type SelectionReason = 'VOTED' | 'REQUIRED_BY_OTHER';
interface SelectedItem {
    itemId: string;
    title: string;
    storyPoints: number;
    reason: SelectionReason;
    requiredBy: string[];
    order: number;
    detail: string;
}
type SkipReason = 'DOES_NOT_FIT' | 'TOO_LARGE' | 'NO_VOTES' | 'CIRCULAR_DEPENDENCY' | 'MISSING_DEPENDENCY';
interface SkippedItem {
    itemId: string;
    title: string;
    storyPoints: number;
    reason: SkipReason;
    detail: string;
}
interface SprintPlan {
    capacity: number;
    totalPoints: number;
    remaining: number;
    ranking: RankedItem[];
    selected: SelectedItem[];
    skipped: SkippedItem[];
}
interface DependencyIssue {
    type: 'CIRCULAR' | 'MISSING' | 'SELF';
    itemIds: string[];
    message: string;
}

declare function tallyBallots(candidateIds: string[], ballots: string[][]): VoteCounts;
declare function votesFromContractCounts(candidateIds: string[], counts: ReadonlyArray<number | bigint>): VoteCounts;

declare function rankItems(items: BacklogItem[], votes: VoteCounts): RankedItem[];

declare function validateDependencies(items: BacklogItem[]): DependencyIssue[];

interface SelectSprintInput {
    items: BacklogItem[];
    votes: VoteCounts;
    capacity: number;
}
declare function selectSprint(input: SelectSprintInput): SprintPlan;

export { type BacklogItem, type DependencyIssue, type RankedItem, type SelectSprintInput, type SelectedItem, type SelectionReason, type SkipReason, type SkippedItem, type SprintPlan, type VoteCounts, rankItems, selectSprint, tallyBallots, validateDependencies, votesFromContractCounts };
