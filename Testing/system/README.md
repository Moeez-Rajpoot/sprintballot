# Full system testing

Tests of the whole system working together: the real web pages, the real back end, the real PostgreSQL database, a real blockchain node and the deployed smart contract. No mock mode and no fake pieces.

Everything uses its own copies, so your demo is never touched:

| Part | Demo | Full system tests |
|---|---|---|
| Blockchain | port 8545 | port 8546 (a fresh Hardhat node) |
| Database | `sprintballot` | `sprintballot_test` (emptied at every run) |
| Back end | port 4000 | port 4200 (browser tests) |
| Front end | port 3000 | port 3200 (browser tests) |

| Folder | Type | Status | Result |
|---|---|---|---|
| `workflow/` | Automated: the whole demo walkthrough through the back end and the blockchain | Done | 5 passed, 0 failed |
| `security/` | Automated: the back end, database and blockchain protecting each other | Done | 4 passed, 0 failed |
| `browser/` | Automated: real Google Chrome on the real screens, with a real wallet signing every vote, and a screenshot of every step (33 pictures) | Done | 5 passed, 0 failed |

**Total: 14 passed, 0 failed.**

## Open problems (to fix later)
None at the moment.

## How to run
From this folder, after `npm install`. PostgreSQL must be running on port 5433, and `backend/`, `frontend/` and `Testing/contract/` must be installed (`setup.ps1` does the first two, then run `npm install` in `Testing/contract`).

- `npm test` runs the workflow and security tests (about 25 seconds)
- `npm run test:workflow`
- `npm run test:security`
- `npm run test:browser` runs the browser tests (needs `npx playwright install chromium` once)

Each subfolder has its own README with the full list of tests.

## What this proves, and what it does not
It proves that the parts fit together: a proposal created in the back end can be put on the blockchain, voted on with real signatures, closed, finalised, read back by the back end, turned into a sprint plan and shown on the screens, and that the failure path works too.

Not covered: the wallet extension MetaMask (the tests use the built-in Dev wallet with public test keys), real email sending, and running the system on a public network.
