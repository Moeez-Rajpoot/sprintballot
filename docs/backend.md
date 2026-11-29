# Back end and database

## What was built
A REST API (Node 22, TypeScript, Express) on port 4000 with a PostgreSQL database. It handles everything that is not voting: accounts and logins, projects and roles, invitations, the backlog with dependencies, sprints, and proposals. The blockchain is the source of truth for voting, so the API never holds a private key and never sends a transaction. It only reads the contract (ethers v6) and copies what it finds into the database.

The code has three layers: `routes` (read the request, send JSON), `services` (the rules: who may do what, validation, workflow) and `repos` (plain SQL with the `pg` driver). The schema is plain SQL files in `migrations/`. Prisma was not used because its engine downloads are blocked in the build environment, and plain SQL is also easier to explain.

## Key design decisions
- **Accounts and access.** Passwords are hashed with bcrypt (cost 12; 4 in tests for speed). Login returns a JWT valid for 12 hours. A user has one role per project (Project Manager or Team Member). Every project route first checks membership: a person outside the project receives 404, not 403, so they cannot learn that a project exists. Team Members get 403 on manager-only actions.
- **Invitations.** The token is 32 random bytes; only its SHA-256 hash is stored, so a database leak does not leak working links. A token expires after 72 hours and works once (the row is locked while it is used, so two simultaneous requests cannot both succeed). The new member chooses their own password, so the Project Manager never sees it. No real email is sent: the message goes to a `dev_mailbox` table that is only readable outside production.
- **Wallet linking.** The user asks for a one-time nonce, signs the message `SprintBallot wallet link / User / Nonce` in their wallet, and the API checks the signature with `verifyMessage`. The nonce is used up on the first attempt and expires after 10 minutes. Several accounts may use the same wallet (the Dev wallets are public test keys, so ownership proves nothing). The contract counts one ballot per wallet address and refuses a voter list with the same address twice, so a new proposal lists a shared wallet once, for the member who joined the project first.
- **Proposals are frozen.** When a proposal is created, the candidate items (title, points, dependencies) and the sprint capacity are copied into it. The eligible voters are all project members with a linked wallet at that moment, the Project Manager included (one ballot each, like everyone else). Later edits cannot change a proposal that people are voting on.
- **Sync, not trust.** `POST /proposals/:id/sync` reads the proposal from the chain (state, ballots, counts, who has voted). On the first call it also parses the `ProposalCreated` event from the create transaction. It then checks that the chain copy has the same items, voters, times and rules as the database; otherwise it answers `CHAIN_MISMATCH`. It is idempotent: it only moves the database towards the chain. An on-chain id is only unique inside one contract, so each proposal also stores the contract address (the database key is `(contract_address, onchain_id)`). After a chain restart or redeploy, ids start at 1 again without clashing, and proposals of an older contract are never read from the new chain: sync returns them unchanged as history.
- **Decisions.** When the chain says FINALISED and no decision exists, the API reads `getResult`, recomputes `keccak256(abi.encode(id, itemRefs, counts, ballots))` and compares it with the hash stored by the contract, then runs `selectSprint` from `@sprintballot/logic` on the frozen candidates and saves the decision once (a unique key makes a second run harmless). The decision keeps the result hash and the finalise transaction hash, so it can be traced to the blockchain record. Vote counts are hidden from the API until the proposal is closed.
- **Deleting a project.** Only the Project Manager can delete a project, and only while none of its proposals is on the blockchain (every proposal is still `DRAFT_DB`). Otherwise the answer is 409 `PROJECT_ON_CHAIN`. The delete runs in one transaction: first the proposals (with their candidates, voters and decision), then the project, whose cascades remove the members list, invitations, backlog, dependencies and sprints. If a proposal turns out to be on the chain, everything is rolled back, so a refused delete changes nothing. User accounts stay, because a person may belong to other projects. The blockchain itself is never touched.
- **Errors and validation.** Every input is checked with zod. Every error has the shape `{ error: { code, message } }`, and unexpected errors never include request bodies or secrets in the log.

## How to run
```
cd backend && npm install
cp .env.example .env          # settings; DEV_WALLET=true shows the dev wallet in the front end
npm run migrate               # create tables in the sprintballot database
npm run seed                  # demo project, six items, Sprint 1, moeez@ and arjun, ridam, amrit, saeed @example.com / Passw0rd!
npm run dev                   # or: npm start   (http://localhost:4000/api)
npm test                      # tests (own database sprintballot_backend_test, wiped on each run)
npm run typecheck
```

## Tests
82 tests in 8 files (Vitest + Supertest, real PostgreSQL, real `@sprintballot/logic`); all 82 passed in the last run. The other 78 do not need a chain or use a small in-memory fake of the contract (`tests/helpers/fakeChain.ts`); the 4 tests in `chain.real.test.ts` use a real Hardhat node and the compiled contract (own node on a free port): the full create, open, vote, close, finalise flow with the E-Commerce example (expected sprint: Registration, Login, Product Search, Notifications, 16 points; Payment and Cart skipped), a failed quorum, a mismatching proposal, and an unreachable node (502). They cover signup and login, wallet signatures and nonce reuse, invitation hashing, expiry and single use, access control on every route (404 for outsiders, 403 for team members), backlog validation and dependency cycles, proposal rules and the sync, decision and history endpoints.

## Known limits
- No rate limiting, no password reset, no email verification, and no way to remove a member or change a wallet that is already linked. These are outside the prototype scope.
- A person whose email already has an account (from another project) is not asked for a new password: the invitation page asks for the password they already have, and the same account is added to the second project as a team member.
- Syncing reads one `hasVoted` per voter (at most 200), which is fine for a prototype but not for large teams.
- The decision uses the item data frozen at proposal creation, not later edits, on purpose.
- Proposals linked before migration 002 have no stored contract address; they are given the current one at their next sync if they match the chain, otherwise they stay as history.
- The chain id and contract address come from environment variables or `contracts/deployments/localhost.json`; there is no multi-network support.
