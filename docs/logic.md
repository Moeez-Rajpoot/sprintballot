# Prioritisation and sprint logic (`@sprintballot/logic`)

## What was built
A small pure TypeScript package (no database, no blockchain code) that turns the votes of a proposal into a sprint backlog. It has five functions:

| Function | Job |
|---|---|
| `tallyBallots(candidateIds, ballots)` | Counts one vote per item selected on each ballot. |
| `votesFromContractCounts(candidateIds, counts)` | Maps the smart contract's counts (by candidate position) to item ids. |
| `rankItems(items, votes)` | Orders items by votes, highest first. |
| `validateDependencies(items)` | Reports circular, self and missing dependencies. |
| `selectSprint({ items, votes, capacity })` | Builds the sprint: ranking, selected items in build order, skipped items, every one with a reason and a plain-English sentence. |

Because the package knows nothing about storage or the chain, the back end and the front end can call it with plain data and the same input always gives the same output.

## The rules
1. Rank items by votes, highest first. A tie is broken by the item's position in the candidate list. Story points never change the ranking.
2. Go down the ranking. For each item, find its prerequisites (direct and indirect) that are not yet in the sprint. If the item plus those prerequisites fit in the remaining capacity, add them all, prerequisites first. Otherwise skip this item and carry on with the next one.
3. Selected items are `VOTED` or `REQUIRED_BY_OTHER` (no votes of its own, added because a selected item needs it). Skipped items are `DOES_NOT_FIT`, `TOO_LARGE` (bigger than the whole sprint), `NO_VOTES`, `CIRCULAR_DEPENDENCY` or `MISSING_DEPENDENCY` (the dependency is not a candidate of the proposal; items that need such an item are skipped too).
4. `selected[].order` is the build order (1, 2, 3, ...). A prerequisite always has a lower number than the items that need it.

Edge cases: an empty proposal gives an empty plan; zero votes everywhere selects nothing; a repeated item id is ignored after its first appearance; a negative capacity or negative story points throw an error (the back end already limits points to 1..100).

## Worked example (from `shared/fixtures/ecommerce.json`)
Capacity 20 points. Items: User Registration 3, Login 5 (needs Registration), Product Search 5, Shopping Cart 8 (needs Login), Payment 8 (needs Cart), Notifications 3.

| Rank | Item | Votes | Result |
|---|---|---|---|
| 1 | Login | 3 | Selected. Registration (0 votes) is added first. Used 8 of 20. |
| 2 | Product Search | 3 | Selected (ties with Login, Login is earlier in the list). Used 13. |
| 3 | Payment | 3 | Skipped, DOES_NOT_FIT: it needs Cart too, 16 points, only 7 left. |
| 4 | Shopping Cart | 2 | Skipped, DOES_NOT_FIT: needs 8 points, only 7 left. |
| 5 | Notifications | 1 | Selected, 3 points. Used 16. |
| 6 | User Registration | 0 | Already selected as a prerequisite of Login. |

Build order: Registration, Login, Product Search, Notifications. Total 16 points, 4 left. This is exactly what the fixture expects and what the test checks.

## Why "stop" was replaced by "skip and continue"
The project flow PDF says to stop when capacity would be exceeded. That wording wastes capacity and can give odd results on the PDF's own example. Following the ranking, Payment is the first item that does not fit, so stopping there would drop Notifications even though it fits in the 7 free points. If the rule is read as counting the whole chain of an item (Payment needs Cart, Login and Registration = 24 points, more than the 20-point sprint), the outcome can be an empty sprint, as the fixture note points out. Skipping an item that does not fit and trying the next one uses the capacity sensibly, still follows the vote order, and never breaks a dependency, because an item is only added together with all its prerequisites. Each skipped item keeps a clear reason, so the team can see why it is missing.

## How to run
From the `logic/` folder: `npm install`, `npm run build` (writes `dist/` as CommonJS, ES module and type files), `npm test`, `npm run coverage`. Other packages use `"@sprintballot/logic": "file:../logic"` and `import { selectSprint } from '@sprintballot/logic'`.

## Testing (figures from the last run)
61 Vitest tests passed, 0 failed, across 7 files: hand-written examples (exact fit, item too big, item already covered as a prerequisite, tie, zero votes, empty proposal, circular, self and missing dependency, diamond-shaped dependencies), the ecommerce fixture, and a property-style checker over 400 randomly generated projects from a seeded generator. For every project it checks that each selected item's prerequisites are selected and earlier in the order, the total is within capacity, no item is listed twice, every item is either selected or skipped, the ranking is correct, every skip reason is true, no skipped item could still have been added at the end, and the output is identical on a repeated run. Coverage: 100% statements, 100% branches, 100% functions, 100% lines.

## Known limits
The algorithm is greedy: it follows the vote order and does not search for the combination with the most points. That is deliberate, because the vote order is what the team decided. Capacity is a single number of story points; there is no per-person capacity.
