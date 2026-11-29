# Full system workflow tests (API and blockchain)

**Type of test:** automated full system workflow tests (Vitest). The real back end, the real PostgreSQL database and a real blockchain node with the deployed smart contract all work together. There is no browser here: where a person would press a button, the test does the same thing by sending the request to the back end or the transaction to the blockchain.

Everything uses its own copies, so the demo is never touched: the database `sprintballot_test` and a Hardhat node on port 8546.

**How to run:** `npm run test:workflow` (from `Testing/system/`). PostgreSQL must be running on port 5433, and `Testing/contract` must have been installed with `npm install`.

**Last run:** 2026-11-29 → **5 passed, 0 failed** (about 10 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `full-journey.test.js` | 4 | All passed | The whole demo walkthrough of the README, in four parts that run one after the other (see below) |
| `failure-path.test.js` | 1 | All passed | A proposal that misses its quorum |

### The full journey (4 parts)
1. **Set-up:** the Project Manager signs up and confirms the email with the code from the mailbox, creates the project "E-Commerce Application" with six items, their dependencies and Sprint 1 (capacity 20), four team members join and everybody links a blockchain account, and the proposal is saved in the database (quorum 4, 3 picks each).
2. **On the blockchain:** "Create on chain" and "Open voting". The four team members vote from their own accounts. The back end sees 4 ballots and the counts stay hidden. A second vote from the same person (`AlreadyVoted`) and closing too early (`VotingStillOpen`) are refused by the blockchain.
3. **Closing and finalising:** the clock is moved forward, the proposal is closed and the counts appear: Registration 0, Login 3, Search 3, Cart 2, Payment 3, Notifications 1. "Finalise result" builds the sprint plan: Registration, Login, Product Search, Notifications, 16 of 20 points. Payment and the Shopping Cart are left out ("Does not fit"). The result hash in the database is the one the contract stored, and anybody can recompute it.
4. **After the end:** the history shows the decision to every member, a finished proposal cannot be changed any more, and a project with a proposal on the blockchain cannot be deleted.

### The failure path
Quorum 4 but only one person votes: finalising is refused (`QuorumNotMet`), marking as failed works, there is no decision, and it is not in the history.

## Errors found
None in the system. While writing the tests, two of my own checks were wrong (not the system): the plan correctly adds Registration because Login needs it, and the blockchain error names needed decoding in the test helper. Both were fixed in the tests.
