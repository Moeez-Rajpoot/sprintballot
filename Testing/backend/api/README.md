# Backend API workflow tests

**Type of test:** automated workflow tests (Vitest). They start the real back end and send real requests to it, with a real PostgreSQL database. The database is a separate one called `sprintballot_test`, which is wiped at the start of every run, so your demo data is never touched.

No real emails are sent. The "emails" with the 6-digit code and the invitation links are saved in the dev mailbox, and the tests read them from there.

**How to run:** `npm run test:api` (from `Testing/backend/`). PostgreSQL must be running on port 5433.

**Last run:** 2026-11-29 → **13 passed, 0 failed** (about 10 seconds)

## What we tested

| File | Tests | Result | What it checks |
|---|---|---|---|
| `accounts.test.js` | 3 | All passed | The whole sign-up journey (sign up, code from the mailbox, confirm the email, log in, "who am I"). Bad sign-up details and used emails are refused. A wrong code, a wrong password and a login before confirming are refused. |
| `projects.test.js` | 3 | All passed | A Project Manager creates and reads a project and its members. A bad name is refused. A team member cannot create or delete projects. |
| `backlog.test.js` | 3 | All passed | Add, change and delete items, story points rules (whole numbers from 1 to 100), dependencies (no self-dependency, no circle), sprints and their capacity. |
| `invitations.test.js` | 4 | All passed | A new person is invited, opens the link and joins as a Team Member. A person who already has an account joins with their existing password (the bug found by hand). A bad email and an existing member are refused. A link works only once, and not when it is cancelled, replaced or made up. |

## Errors found
None in the back end.

## Not covered
Proposals, voting and syncing with the blockchain. Those need the smart contract and are covered by `Testing/system/`.
