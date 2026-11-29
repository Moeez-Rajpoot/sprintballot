# Defects log

Problems found by the tests in other components' code. The test owner does not change those packages; the owner or the lead applies the fix. Status values: Open, Fixed, Worked around, Accepted.

The table below is copied into [TEST_RESULTS.md](TEST_RESULTS.md) by `scripts/report.mjs`. Add one row per defect and keep the id format `D-nn`.

## Defect log

| Id | Test | Package | Status | Summary |
|---|---|---|---|---|
| D-01 | E-01 (first run against a restarted chain) | backend | Fixed | After the local chain is restarted, new proposals cannot be linked to the chain: sync answers 409 ONCHAIN_ID_TAKEN because old proposals in the database still own on-chain ids 1, 2, 3 |

## Details

### D-01 Stale on-chain ids after a chain restart (Low)

- **Found by:** the end-to-end test E-01. The first run against a freshly started Hardhat node failed at "PM creates the proposal on chain": the page stayed on "Draft (not on chain yet)" and showed "That on-chain proposal belongs to a different proposal."
- **What happened:** the development database still held proposals from an earlier run, each linked to an on-chain id (1, 2, ...). A new Hardhat node starts counting proposal ids at 1 again, so the first new proposal got id 1, which the database already assigned to an old proposal. The back end correctly refused to link the same chain id twice (`ONCHAIN_ID_TAKEN`, test A-112 shows this check works), so the Project Manager could never get past this step.
- **Expected:** a developer or examiner who stops and restarts the demo (`scripts/dev-down.sh`, then `scripts/dev-up.sh`) can create proposals again.
- **Probable cause:** `proposals.onchain_id` is unique on its own. The chain it belongs to (contract address and chain id) is not part of the key.
- **Suggested fix (backend):** add a `contract_address` column to `proposals` and make the unique key `(contract_address, onchain_id)`. The sync service would fill it from the configured contract address and compare it on every read. Old proposals of a dead chain would then simply stay as history of that old contract.
- **Work-around in place (scripts, not backend code):** `scripts/dev-up.sh` removes proposals that are linked to a chain id whenever it has to deploy a new contract (a new contract means a new or restarted chain), and says so in its output. `scripts/test-all.sh` runs the browser test on its own database (`sprintballot_e2e`), which is wiped and seeded for every run. With these two measures the problem cannot hit the normal demo or the tests, but it would still hit someone who restarts only the Hardhat node by hand.

## Observations (not defects)

These are things the tests showed that are worth knowing or mentioning in the dissertation. They need no change.

- The largest allowed proposal (32 items, 200 voters) costs about 9.9 million gas to create (measured while writing test C-07g). This fits in one transaction on the Hardhat node (per-transaction cap 16.7 million) but it is a real cost on a public chain.
- Deleting a backlog item also deletes proposals that exist only in the database (DRAFT_DB) and use it; test A-58 only checks that the answer is a clean one, never a server error.
- Votes are public on the chain (wallet address and chosen positions). The API and the page hide the counts until voting is closed, but the chain itself cannot. Test C-39 documents that `getCounts` works while voting is open.
- MetaMask could not be tested because the sandbox has no browser extension. All browser tests use the Dev wallet, which signs with the Hardhat test keys.
- Package tests of the other developers use their own databases and chains and passed in the last recorded run (see TEST_RESULTS.md).

### D-01 status update

Fixed in the back end (migration `002_contract_address.sql`): proposals now store the contract address and the unique key is `(contract_address, onchain_id)`. The work-around in `dev-up.sh` is no longer needed but is harmless.
