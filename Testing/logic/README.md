# Logic testing

Tests for the logic package (`logic/`): counting votes, ranking, checking dependencies and choosing the sprint. It is pure code with no database or blockchain, so the tests are fast and need nothing else running. They are written in plain JavaScript and read the source in `logic/src`.

| Folder | Type | Status | Result |
|---|---|---|---|
| `unit/` | Automated unit tests (Vitest) | Done | 11 passed, 0 failed |
| `workflow/` | Automated full-journey tests (ballots to sprint plan) | Done | 2 passed, 0 failed |

**Total: 13 passed, 0 failed.**

## Open problems (to fix later)
None at the moment.

## How to run
From this folder, after `npm install`:

- `npm test` runs everything
- `npm run test:unit`
- `npm run test:workflow`

Each subfolder has its own README with the full list of tests.

## Not covered
Security testing does not apply here, because this package never touches users, passwords or the network.
