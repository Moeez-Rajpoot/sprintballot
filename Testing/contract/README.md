# Contract testing

Tests for the smart contract (`contracts/contracts/BacklogGovernance.sol`), written in plain JavaScript. They test the REAL contract of the project, not a copy, on Hardhat's own pretend blockchain. No node, wallet or network is needed, and the real `contracts/` folder is left clean: the compiled files and cache go into this folder.

| Folder | Type | Status | Result |
|---|---|---|---|
| `unit/` | Automated unit tests | Done | 9 passed, 0 failed |
| `workflow/` | Automated full-lifecycle tests | Done | 2 passed, 0 failed |
| `security/` | Automated security checks | Done | 4 passed, 0 failed |

**Total: 15 passed, 0 failed.**

## Open problems (to fix later)
None at the moment.

## How to run
From this folder, after `npm install` (the first run also downloads the Solidity compiler):

- `npm test` runs everything (about 10 seconds)
- `npm run test:unit`
- `npm run test:workflow`
- `npm run test:security`

Each subfolder has its own README with the full list of tests.

## Not covered
The contract is tested alone. How the back end and the front end talk to it is covered by `Testing/system/`.
