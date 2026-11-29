# Backend testing

Tests for the REST API (`backend/`), all written in plain JavaScript. They use a separate PostgreSQL database called `sprintballot_test` that is wiped at the start of every run. No real email is sent.

| Folder | Type | Status | Result |
|---|---|---|---|
| `unit/` | Automated unit tests (Vitest) | Done | 12 passed, 0 failed |
| `api/` | Automated workflow tests against the real API and database | Done | 13 passed, 0 failed |
| `security/` | Automated security checks | Done | 10 passed, 0 failed |

**Total: 35 passed, 0 failed.**

## Open problems (to fix later)
None at the moment.

## How to run
From this folder, after `npm install`, with PostgreSQL running on port 5433 and `backend/` installed (`setup.ps1` does that):

- `npm test` runs everything (about 25 seconds)
- `npm run test:unit`
- `npm run test:api`
- `npm run test:security`

Each subfolder has its own README with the full list of tests and results.

## Not covered
Proposals, voting and syncing with the blockchain, because they need the smart contract. They are covered by the tests in `Testing/system/`.
