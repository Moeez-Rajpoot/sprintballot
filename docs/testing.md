# Testing SprintBallot

This page explains, in plain English, how the prototype was tested and what the tests showed. The detailed plan is in `TEST_PLAN.md`, the numbers of the last run are in `TEST_RESULTS.md` (generated from the real run, not typed by hand) and problems found are in `DEFECTS.md`.

## Approach

The project does not use interviews, surveys or recruited participants. The prototype is checked with synthetic projects and controlled technical scenarios, as the project flow document asks. All data is made up. The chain is a local Hardhat test chain, so no real money is involved.

The tests were written **from the specification and the project flow document, not from the code** that they test. This is why the contract has two sets of tests: the contract developer's own tests, and a separate black-box set (`tests/src/contract`) that only uses the agreed ABI and the compiled contract. A shared mistake in the code and in its own tests would not survive the second set.

## Four levels

| Level | What it checks | Real parts used |
|---|---|---|
| Package tests | Each developer's own unit tests (logic, contract, back end, front end), with coverage | the package itself |
| Requirement tests | The rules of the smart contract and of the sprint logic, one test per rule | compiled contract on a real Hardhat node; the built logic package |
| API integration tests | The REST API with the database and the chain working together | real back end, real Postgres, real Hardhat node and contract |
| End-to-end tests | The whole flow in a browser, like a person would use it | real front end, back end, database, chain and Chromium |

## How the expected results were found

For every sprint scenario (the e-commerce example, a tie, a circular dependency, a missing dependency, an item that is too large, a single item, a whole dependency chain and a quorum that is not reached) the expected ranking, build order and story points were **worked out by hand** from the rules in the specification. The working-out is written in each fixture file in `shared/fixtures/`. The test then compares the program's answer with the hand result. The same ballots were also used on the contract, where the expected vote counts were calculated by hand and the result hash was rebuilt independently inside the test.

Time rules (a vote one second before the start, exactly at the start, one second before the end, exactly at the end, a close request too early) are tested by asking the test chain to give a block an exact timestamp. This makes the boundary tests exact and repeatable.

## The nine checks from the project flow

| Check | How it is tested |
|---|---|
| A valid member can vote | contract tests, API flow, browser flow |
| A non-member cannot vote | contract tests (also the Project Manager is not a voter by default) |
| The same member cannot vote twice | contract tests, API flow, browser flow (the form disappears) |
| A vote after the deadline is rejected | contract tests at the exact boundary seconds |
| The proposal cannot be finalised before voting closes | contract tests (still open, and past the end time but not closed), API flow |
| A quorum failure prevents finalisation | contract tests, API flow, browser flow (plain message, then "mark failed") |
| The voting result is calculated correctly | hand-calculated counts, rebuilt result hash, ballots to counts to ranking |
| Dependency and capacity rules give the expected sprint | logic fixtures, API flow, browser flow (16 of 20 points) |
| The decision can be retrieved and linked to the blockchain record | result and event read back later by anyone, history page shows transaction hashes and result hash, and the browser test looks the same hashes up on the chain |

## Extra checks

- **Mutation check.** The contract was broken on purpose in 20 different ways, one rule at a time (for example "a member can vote twice", "finalise ignores the quorum"). A good test set must fail for each broken copy. In the recorded run, an unchanged contract produced no failures and all 20 broken copies were detected, each by the test written for that rule.
- **Security basics.** The server holds no private keys and sends no transactions (checked by scanning its source). Passwords and invitation tokens are stored only as hashes. Strange input (SQL-like text, huge text, wrong types) never gives a server error.
- **Accessibility.** An automatic scan (axe-core, WCAG 2 A and AA rules) of the main pages found no serious problems, and the login form works with the keyboard only. The phone width has no sideways scrolling.

## What was found

The tests found one real problem (D-01): after the local chain is restarted, the database still holds old proposals that own the same on-chain ids as new ones, so new proposals cannot be linked. It is worked around in the start script and the test script, and a fix for the back end is proposed in `DEFECTS.md`. Apart from that, every test passed in the last run. One reading of the specification was needed in three places (listed in `TEST_PLAN.md`, section 5), for example that the PDF's wording "stop when capacity would be exceeded" was deliberately replaced by "skip the item and carry on".

## How to run

`scripts/test-all.sh` runs everything and writes `docs/TEST_RESULTS.md`. Single levels: `cd tests && npm run test:contract`, `test:logic`, `test:api`, `test:e2e` (start the system with `scripts/dev-up.sh` first).

## Limits

Only a local chain was used. The browser tests sign with the Dev wallet (Hardhat test keys); MetaMask could not be tried. The automatic accessibility scan finds only part of the possible problems. There are no load, gas-optimisation or long-running tests. The tests can only be as good as the specification they come from.
