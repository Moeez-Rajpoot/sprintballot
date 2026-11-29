# Contract unit tests

**Type of test:** automated unit tests (Hardhat with Mocha and Chai). Each test calls functions of the real `BacklogGovernance` contract on Hardhat's pretend blockchain and checks the result. The pretend blockchain lives inside the test program, so nothing else needs to run, and we can move the clock forward whenever we like.

**How to run:** `npm run test:unit` (from `Testing/contract/`)

**Last run:** 2026-11-29 → **9 passed, 0 failed** (about 2 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `deployment.test.js` | 2 | All passed | Deploying (the manager is remembered, no proposals at the start). Creating a proposal: it starts as a draft and the items, voters and settings are saved. Wrong settings are refused: fewer than 2 or more than 32 items, no voters, a bad number of picks, bad times, a quorum that is too big, the same voter twice. |
| `voting.test.js` | 3 | All passed | A vote adds one vote to each picked item, votes of different people add up, and ballots are remembered. A second ballot, a person not on the list, too early and too late are refused. Bad ballots (empty, too many picks, an item that does not exist, the same item twice) are refused and change nothing. |
| `states.test.js` | 4 | All passed | Opening, closing (not before the end time), and no votes on a closed proposal. Finalising needs the quorum and stores a result hash that anybody can recompute. Marking as failed works only when the quorum was missed. An unknown proposal is refused. |

## Errors found
None. Everything passed.
