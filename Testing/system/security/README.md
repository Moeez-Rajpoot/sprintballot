# Full system security tests

**Type of test:** basic security checks across the whole system (Vitest). The back end, the database and the blockchain protect each other. The questions: can somebody link a wallet that is not theirs, vote without being allowed, or trick the database into mixing up its records with the blockchain?

Everything uses its own copies, so the demo is never touched (database `sprintballot_test`, blockchain on port 8546).

**How to run:** `npm run test:security` (from `Testing/system/`)

**Last run:** 2026-11-29 → **4 passed, 0 failed** (about 10 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `system-security.test.js` | 4 | All passed | See below |

- **Linking a blockchain account to a person:** a signature made with a different account is refused, a made-up address and signature are refused, the same signature cannot be used twice (no replay), and a team member cannot link the Project Manager's account (403).
- **The blockchain refuses people the back end did not allow:** a person without a linked account is never on a voter list, a team member cannot create or open a proposal on the blockchain, and an account that is not on the list cannot vote.
- **The back end only believes the real blockchain:** a transaction that does not exist, a text that is not a transaction hash, and a real transaction that did not create a proposal are all refused. One blockchain proposal cannot be linked to two proposals of the database.
- **Mismatches and who may sync:** a proposal on the chain whose settings differ from the database (a different quorum) is refused with `CHAIN_MISMATCH`. A person outside the project gets 404, a person who is not logged in gets 401, a team member can sync but the back end never sends anything to the blockchain (no new block), and a team member cannot create proposals in the back end (403).

## Errors found
None. Everything passed.
