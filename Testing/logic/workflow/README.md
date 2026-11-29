# Logic workflow tests

**Type of test:** automated workflow tests (Vitest). They run the whole journey in one go, the way the app does when a proposal is finalised: ballots → vote counts → ranking → sprint plan.

**How to run:** `npm run test:workflow` (from `Testing/logic/`)

**Last run:** 2026-11-29 → **2 passed, 0 failed** (under 1 second)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `ballots-to-sprint.test.js` | 2 | All passed | The online shop example, see below |

**The online shop example:** five team members vote on a shop backlog with 6 items (Registration, Login, Product Search, Notifications, Shopping Cart, Payment).
1. The vote counts are right, and the sprint for a capacity of 12 is Registration, Login, Product Search, Notifications (exactly 12 points). Payment and the Cart are left out because they do not fit.
2. The votes read from the smart contract give exactly the same plan as the votes counted from the ballots. A capacity of 25 fits everything, and the backlog has no dependency problems.

## Errors found
None. Everything passed.
