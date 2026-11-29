# Logic unit tests

**Type of test:** automated unit tests (Vitest). Each test gives one piece of the logic package some inputs and checks the answers. No server, database or blockchain is needed. The tests read the source code of `logic/src` directly.

**How to run:** `npm run test:unit` (from `Testing/logic/`)

**Last run:** 2026-11-29 → **11 passed, 0 failed** (under 1 second)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `tally.test.js` | 2 | All passed | Counting votes: one vote per ballot per item, a repeated item on one ballot counts once, unknown ids are ignored, nobody voted gives 0. Reading the counts from the contract (by position, big numbers, a wrong length is refused). |
| `rank.test.js` | 2 | All passed | Most votes first with ranks from 1. Ties keep the list order (story points do not matter), and missing or impossible vote numbers count as 0. |
| `validate.test.js` | 2 | All passed | The dependency check: no problems in a chain or a diamond, an item that depends on itself, a missing dependency, and a loop (reported once, and an item that only needs the loop is not part of it). |
| `sprint.test.js` | 5 | All passed | Choosing the sprint: the most votes first and never over the capacity, skip-and-continue when something does not fit, items with no votes or too large, prerequisites (added first, points counted once, counted in the capacity), and items that can never be built (loops, missing dependencies, bad numbers). |

## Errors found
None. Everything passed.
