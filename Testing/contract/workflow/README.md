# Contract workflow tests

**Type of test:** automated workflow tests (Hardhat with Mocha and Chai). They run a whole proposal from start to end on Hardhat's pretend blockchain, the way the real app uses the contract: create → open → people vote → time passes → close → finalise (or mark as failed).

**How to run:** `npm run test:workflow` (from `Testing/contract/`)

**Last run:** 2026-11-29 → **2 passed, 0 failed** (under 1 second)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `lifecycle.test.js` | 2 | All passed | See below |

- **The happy path:** a draft is opened, three of four voters vote (quorum 3), the time ends, the manager closes and finalises. The counts (3, 1, 1) and the number of ballots are correct. Then voting and marking as failed are refused, and the result hash stays exactly the same.
- **The failure path:** the quorum is 3 but only one person votes. Finalising is refused, marking as failed works, and the votes can still be read.

## Errors found
None. Everything passed.
