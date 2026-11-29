# Contract security tests

**Type of test:** basic security checks (Hardhat with Mocha and Chai). The questions are: who is allowed to do what, can anybody cheat or change a result, and can anybody take control? On a blockchain nothing can be taken back, so the rules inside the contract must be strict.

**How to run:** `npm run test:security` (from `Testing/contract/`)

**Last run:** 2026-11-29 → **4 passed, 0 failed** (under 1 second)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `access-control.test.js` | 4 | All passed | See below |

- **Only the Project Manager runs proposals:** a normal voter and an outsider are both refused for creating, opening, closing, finalising and failing. The contract has no function to change the manager (no `transferOwnership`, no `selfdestruct`, no upgrade) or to add a voter later.
- **Only people on the voter list vote, and only once:** the manager has no right to vote unless on the list, the same item many times and a ballot of 200 picks are refused, trying to vote again always fails, and only the first vote counts.
- **The steps cannot be skipped:** no closing early to cut the voting short, no finalising without closing, no finalising when the quorum was missed, and no marking as failed when the quorum was met.
- **The contract holds no money:** sending ether to it fails, and attaching ether to a vote fails.

## Errors found
None. Everything passed.

## Not covered
A professional audit, gas attacks and formal verification are outside the scope of this basic prototype. The contract also has no way to remove a voter or cancel a proposal once created. That is a design choice and was not tested as a problem.
