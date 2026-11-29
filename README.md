# SprintBallot

A prototype for an MSc dissertation: **blockchain-based Agile backlog governance**.

A Project Manager creates a proposal that lists backlog items. Team members vote. A smart contract enforces the voting rules and stores the result. The system then builds a sprint backlog from the votes, respecting item dependencies and the sprint capacity. The decision is shown together with its blockchain references (transaction hashes and a result hash).

Everything uses synthetic data and a local test chain. There are no real users, no real money and no public network.

## What is in the repository

| Folder | What it is |
|---|---|
| `contracts/` | The Solidity contract `BacklogGovernance`, Hardhat config, deploy script |
| `logic/` | `@sprintballot/logic`: ranking, dependency and capacity rules (pure TypeScript) |
| `backend/` | REST API (Node, Express, Postgres). Reads the chain, never sends transactions |
| `frontend/` | Web app (Next.js). Members sign transactions with their own wallet |
| `shared/` | The agreed contract ABI and shared types |
| `scripts/` | Install, start and stop scripts |

## What you need

- Node.js 22 and npm
- PostgreSQL 16 on port **5433** (user `sprintballot`, no password). The scripts start it if it is down.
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
| Postgres | localhost:5433 (database `sprintballot`) |
11. **Try the failure path.** Create a second proposal with quorum 4, let only one member vote, fast-forward, close, then press **Finalise result**: the chain refuses with a quorum message. Press **Mark as failed**: no sprint plan is made and the proposal is not in the history.
12. **Try the invitation flow.** As the Project Manager open **Team**, invite a new person. The link appears on the page (no real email is sent; the "email" is also in `GET /api/dev/mailbox`). Open the link in a private window and choose a password. The Project Manager never sees it.

