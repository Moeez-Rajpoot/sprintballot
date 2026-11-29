# SprintBallot

A prototype for an MSc dissertation: **blockchain-based Agile backlog governance**.

A Project Manager creates a proposal that lists backlog items. Team members vote. A smart contract enforces the voting rules and stores the result. The system then builds a sprint backlog from the votes, respecting item dependencies and the sprint capacity. The decision is shown together with its blockchain references (transaction hashes and a result hash).

Everything uses synthetic data and a local test chain. There are no real users, no real money and no public network.

## What is in the repository

| Folder | What it is |
|---|---|
| `contracts/` | The Solidity contract `BacklogGovernance`, Hardhat config, deploy script, tests |
| `logic/` | `@sprintballot/logic`: ranking, dependency and capacity rules (pure TypeScript) |
| `backend/` | REST API (Node, Express, Postgres). Reads the chain, never sends transactions |
| `frontend/` | Web app (Next.js). Members sign transactions with their own wallet |
| `shared/` | The agreed contract ABI, shared types and the test fixtures |
| `tests/` | Requirement tests, API integration tests and browser tests |
| `scripts/` | Install, start, stop and test-everything scripts |
| `docs/` | Architecture notes per component, test plan, test results, defects |

## What you need

- Node.js 22 and npm
- PostgreSQL 16 on port **5433** (user `sprintballot`, no password). The scripts start it if it is down.
- For the browser tests: Chromium (via Playwright)
- MetaMask is optional. The app also has a **Dev wallet** that signs with the well-known Hardhat test keys, so no browser extension is needed.

## Install

```bash
scripts/install.sh
```

This runs `npm install` in each folder (never at the repository root), builds `logic` first (the back end and front end use it) and compiles the contract.

## Run

```bash
scripts/dev-up.sh      # start everything (safe to run twice)
# open http://localhost:3000
scripts/dev-down.sh    # stop everything
```

`dev-up.sh` does this, in order: makes sure Postgres is running, starts the Hardhat node, deploys the contract (writes `contracts/deployments/localhost.json`), creates the database tables and demo data, starts the back end, starts the front end, and waits until each part answers. Process ids and logs are in `.run/`.

Set `FRONTEND_MODE=prod` to run a production build of the front end instead of the dev server.

## Ports

| Part | Address |
|---|---|
| Front end | http://localhost:3000 |
| Back end API | http://localhost:4000/api (health: `/api/health`, settings: `/api/config`) |
| Hardhat node | http://127.0.0.1:8545 (chain id 31337) |
| Postgres | localhost:5433 (database `sprintballot`; `sprintballot_test` is used by the integration tests) |

The automatic tests use their own copies on other ports (back end 4100, Hardhat node 8546), so they do not disturb a running demo.

## Demo accounts

All passwords are `Passw0rd!`.

| Person | Email | Role | Dev wallet account |
|---|---|---|---|
| Project Manager | `moeez@example.com` | PROJECT_MANAGER | #0 (the contract's Project Manager) |
| Arjun | `arjun@example.com` | TEAM_MEMBER | #1 |
| Ridam | `ridam@example.com` | TEAM_MEMBER | #2 |
| Amrit | `amrit@example.com` | TEAM_MEMBER | #3 |
| Saeed | `saeed@example.com` | TEAM_MEMBER | #4 |

The seed creates the project "E-Commerce Application" with six backlog items and "Sprint 1" (capacity 20 story points). The Project Manager (account #0) and the team members already have their wallets linked, so all five can vote.

The Hardhat accounts are public test keys. They hold no value and must never be used anywhere else.

## Demo walkthrough

This reproduces the example from the project flow document. Use a separate private browser window for each person, because the wallet choice is remembered per browser.

1. **Log in as the Project Manager.** Open http://localhost:3000, log in as `moeez@example.com`. Open the project **E-Commerce Application**.
2. **Look around.** Team: the Project Manager and four team members, all with a linked wallet. Backlog: User Registration 3, Login 5 (needs Registration), Product Search 5, Shopping Cart 8 (needs Login), Payment 8 (needs Shopping Cart), Notifications 3. Sprints: Sprint 1, capacity 20.
3. **Connect the PM wallet.** In the bar at the top choose the Dev wallet account **#0** and press **Use Dev wallet**.
4. **Create the proposal.** Open **Proposals**. Give a title, tick all six items **in this order**: Registration, Login, Search, Cart, Payment, Notifications (the order breaks ties). Set "Items each voter may pick" to 3 and the quorum to 4. Keep the default times. Press **Save proposal**.
5. **Put it on the chain.** On the proposal page press **Create on chain**, then **Open voting**. Each step shows Waiting for wallet, Waiting for confirmation, then Confirmed.
6. **Vote as the team.** In a private window per person, log in, open the proposal, choose the Dev wallet account of that person, tick the items and press **Sign and submit my vote**:

   | Member (account) | Ticks |
   |---|---|
   | Arjun (#1) | Login, Product Search, Payment |
   | Ridam (#2) | Login, Product Search, Shopping Cart |
   | Amrit (#3) | Login, Payment, Shopping Cart |
   | Saeed (#4) | Product Search, Payment, Notifications |
   | Moeez, the Project Manager (#0) | optional: the Project Manager is a voter too, with one ballot like everyone else. The counts below assume the PM does not vote. If the PM votes for Login, Login gets 4 votes and the sprint stays the same. |

   Each tick is one vote. Try voting twice with the same member: the form is gone, and the chain would refuse it anyway ("You have already voted on this proposal.").
7. **Try to close too early.** As the Project Manager press **Close voting**. The chain refuses and the page explains that voting is still open. Vote counts stay hidden while voting is open.
8. **Fast-forward the chain clock.** In the **Dev tools** box type `100000` seconds and press **Fast-forward** (or use "Dev: jump to just after the end time"). Press **Close voting**. The vote counts appear: Registration 0, Login 3, Search 3, Cart 2, Payment 3, Notifications 1.
9. **Finalise.** Press **Finalise result**. The sprint backlog appears: build order **User Registration, Login, Product Search, Notifications**, 16 of 20 story points. Payment and Shopping Cart are listed as "Does not fit" (Payment needs Cart, Login and Registration, 24 points). Registration is marked "Needed by another item".
10. **Check the history.** Open **History**. The decision shows the on-chain proposal id, the result hash and the create and finalise transaction hashes. Anyone can look these up on the chain.
11. **Try the failure path.** Create a second proposal with quorum 4, let only one member vote, fast-forward, close, then press **Finalise result**: the chain refuses with a quorum message. Press **Mark as failed**: no sprint plan is made and the proposal is not in the history.
12. **Try the invitation flow.** As the Project Manager open **Team**, invite a new person. The link appears on the page (no real email is sent; the "email" is also in `GET /api/dev/mailbox`). Open the link in a private window and choose a password. The Project Manager never sees it.

## Run the tests

```bash
scripts/test-all.sh                 # everything, then writes docs/TEST_RESULTS.md
SKIP_E2E=1 scripts/test-all.sh      # without the browser test
cd tests && npm run test:contract   # contract requirement tests (black box)
cd tests && npm run test:logic      # logic requirement tests
cd tests && npm run test:api        # API integration tests (real database and chain)
cd tests && npm run test:e2e        # browser test; run scripts/dev-up.sh first
```

Each package also has its own `npm test` (and `npm run coverage` for `logic/` and `contracts/`). The plan is in [docs/TEST_PLAN.md](docs/TEST_PLAN.md), the real results of the last run in [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md), problems found in [docs/DEFECTS.md](docs/DEFECTS.md) and a plain-English summary in [docs/testing.md](docs/testing.md).

## Troubleshooting

- **Postgres is down:** `scripts/dev-up.sh` starts it, or start your local PostgreSQL 16 service on port 5433.
- **A port is already in use:** run `scripts/dev-down.sh`. The scripts only stop processes they started themselves.
- **The chain was restarted:** a fresh Hardhat node has no contract. `scripts/dev-up.sh` notices this and deploys again. Old proposals in the database then no longer exist on the chain; use a fresh proposal.
- **Voting window problems:** the chain clock, not your computer clock, decides. Use the Dev tools box to move it.
- **Logs:** `.run/hardhat.log`, `.run/backend.log`, `.run/frontend.log`.

## Known limits (prototype)

One member is one ballot; no weighted, quadratic or delegated voting. Ballots are public on the chain (wallet addresses are visible). Only a local Hardhat chain is supported. No real email is sent. MetaMask support is written but was not tried in this sandbox.
