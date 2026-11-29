# SprintBallot test plan

This plan lists what is tested, where the requirement comes from, which test checks it and how to run it. The results of the last real run are in [TEST_RESULTS.md](TEST_RESULTS.md) (generated, never typed by hand). Defects found are in [DEFECTS.md](DEFECTS.md).

All data is synthetic. No participants, no real money.

## 1. Test levels

| Level | Id prefix | What it checks | Real parts used | Where |
|---|---|---|---|---|
| Package tests | none | Each developer's own unit tests | the package itself | `logic/`, `contracts/`, `backend/`, `frontend/` |
| Contract requirement tests (black box) | C- | The rules of the smart contract, written from the spec and the project flow, not from the contract code | compiled contract bytecode, the ABI in `shared/governanceAbi.ts`, a real Hardhat node (port 8546) | `tests/src/contract/` |
| Logic requirement tests | L- | Ranking, dependency and capacity rules with hand-calculated fixtures | the built `@sprintballot/logic` package | `tests/src/logic/` |
| API integration tests | A- | The REST API together with the database and the chain | real back end (port 4100), real Postgres (`sprintballot_test`), real Hardhat node (8546), real contract | `tests/src/api/` |
| End-to-end tests | E- | The whole flow as a person would do it in a browser | real front end (3000), back end (4000), Postgres, Hardhat node (8545), Chromium, Dev wallet | `tests/e2e/` |

How the expected results were found: for every fixture in `shared/fixtures/` the expected ranking, build order and points were calculated by hand using the rules in SPEC section 2. The working-out is in the `note` field of each fixture. Contract counts and hashes in the requirement tests are also worked out by hand, or rebuilt independently inside the test (for example the result hash).

Time boundaries (just before, at and just after the start and end times) are tested by asking the Hardhat node to give a block an exact timestamp (`evm_setNextBlockTimestamp`) and sending the transaction in that block.

## 2. The nine checks of the project flow

Taken from section 16 of the project flow document ("How We Will Test It"). Each check is covered by several tests; the generated results file shows whether they all passed in the last run.

| # | Check | Tests |
|---|---|---|
| F1 | Valid member can vote | C-20, C-21, A-83, E-01 |
| F2 | Non-member cannot vote | C-22, C-23 |
| F3 | Same member cannot vote twice | C-24, A-84, E-01 |
| F4 | Vote after the deadline is rejected | C-25, C-26, C-27, C-28, C-29 |
| F5 | Proposal cannot be finalised before voting closes | C-50, C-51, C-44, A-85 |
| F6 | Quorum failure prevents finalisation | C-52, C-53, C-54, C-80, C-81, A-100, A-101, E-20 |
| F7 | Voting result is calculated correctly | C-57, C-58, L-10, L-40, L-41, L-43, A-86, E-01 |
| F8 | Dependency and capacity rules give the expected sprint | L-01, L-06, L-20, L-25, L-30, A-87, E-01 |
| F9 | Final decision can be retrieved and linked to the blockchain record | C-70, A-88, A-89, A-90, E-01 |

The other checks in the flow document are also covered: eligibility, duplicate vote, voting period and proposal state (section 8 table, tests C-22 to C-31), team members create their own password (section 4, tests A-24 to A-26 and E-11), only governance data on chain (section 15, tests C-09 and C-93), story points never decide the ranking (section 5, tests L-10 to L-12), result retrievable and linked to the transaction (section 13, tests C-70, A-88 and E-01).

## 3. Requirements and tests

To run a single test: `cd tests && npm run <script> -- -t "<id>"` (Playwright: `-g "<id>"`). Scripts: `test:contract`, `test:logic`, `test:api`, `test:e2e`. The first three start their own Hardhat node, the API tests also start the back end. The end-to-end tests need the whole system: run `scripts/dev-up.sh` first and `scripts/dev-down.sh` afterwards.

| Requirement | Source | Test id | Level | Expected | How to run |
|---|---|---|---|---|---|
| **Smart contract: set-up and proposal creation** | | | | | |
| Project Manager is set in the constructor; the contract holds no ether | Spec 1 | C-01 | Contract | projectManager equals the deployer; balance 0; a plain ether transfer is refused | `cd tests && npm run test:contract -- -t "C-01"` |
| createProposal stores items, voters, rules and times; state DRAFT; id 1 | Spec 1 | C-02 | Contract | getProposal, getItemRefs, getVoters, getCounts return what was sent | `cd tests && npm run test:contract -- -t "C-02"` |
| ProposalCreated is emitted with the stored values | Spec 1 | C-03 | Contract | Event arguments match | `cd tests && npm run test:contract -- -t "C-03"` |
| Proposal ids count up from 1 | Spec 1 | C-04 | Contract | Second proposal gets id 2 | `cd tests && npm run test:contract -- -t "C-04"` |
| Only the Project Manager may create | Spec 1 | C-05 | Contract | Member call reverts NotProjectManager | `cd tests && npm run test:contract -- -t "C-05"` |
| Invalid parameters are refused: 1 item, 33 items, 0 voters, 201 voters, zero address, duplicate voter, maxSelections 0 or above item count, end <= start, end in the past, quorum above voters | Spec 1 | C-06 | Contract | Each case reverts InvalidParameters (12 cases, C-06a to C-06l) | `cd tests && npm run test:contract -- -t "C-06"` |
| Edge values are accepted: 2 items, 32 items, 200 voters, maxSelections = item count, quorum = voters, quorum 0, start in the past | Spec 1 | C-07 | Contract | Each case succeeds (7 cases, C-07a to C-07g) | `cd tests && npm run test:contract -- -t "C-07"` |
| Unknown proposal id | Spec 1 | C-08 | Contract | ProposalNotFound | `cd tests && npm run test:contract -- -t "C-08"` |
| Only a hash of each item id is stored (no titles) | Spec 1; PDF s15 | C-09 | Contract | itemRefs equal keccak256(uuid) | `cd tests && npm run test:contract -- -t "C-09"` |
| **Smart contract: voting (project-flow checks F1 to F4)** | | | | | |
| F1 An eligible member can vote; ballot, counts and event are recorded | PDF s16, s8 | C-20 | Contract | hasVoted true, getBallot and getCounts correct, VoteCast emitted | `cd tests && npm run test:contract -- -t "C-20"` |
| F1 Every eligible member can vote; counts add up | PDF s16 | C-21 | Contract | Counts [1,3,1,2] for four hand-made ballots | `cd tests && npm run test:contract -- -t "C-21"` |
| F2 A non-member cannot vote | PDF s16, s8 (Eligibility) | C-22 | Contract | NotEligible; isEligible false; no ballot counted | `cd tests && npm run test:contract -- -t "C-22"` |
| F2 The Project Manager is not automatically a voter | Spec 1 | C-23 | Contract | NotEligible | `cd tests && npm run test:contract -- -t "C-23"` |
| F3 Same member cannot vote twice | PDF s16, s8 (Duplicate vote) | C-24 | Contract | AlreadyVoted, also with a different choice; first ballot stays the only one | `cd tests && npm run test:contract -- -t "C-24"` |
| F4 Vote one second before the end time is accepted (boundary) | PDF s16, s8 (Voting period) | C-25 | Contract | Vote succeeds | `cd tests && npm run test:contract -- -t "C-25"` |
| F4 Vote exactly at the end time is rejected (boundary) | PDF s16 | C-26 | Contract | OutsideVotingWindow | `cd tests && npm run test:contract -- -t "C-26"` |
| F4 Vote after the end time is rejected even if the proposal was not closed | PDF s16 | C-27 | Contract | OutsideVotingWindow while state is still OPEN | `cd tests && npm run test:contract -- -t "C-27"` |
| Vote one second before the start time is rejected (boundary) | Spec 1 | C-28 | Contract | OutsideVotingWindow | `cd tests && npm run test:contract -- -t "C-28"` |
| Vote exactly at the start time is accepted (boundary) | Spec 1 | C-29 | Contract | Vote succeeds | `cd tests && npm run test:contract -- -t "C-29"` |
| Voting needs state OPEN: DRAFT, CLOSED and unknown ids are refused | PDF s8 (Proposal state) | C-30, C-31, C-32 | Contract | InvalidState (DRAFT, CLOSED), ProposalNotFound | `cd tests && npm run test:contract -- -t "C-30"` |
| Selection rules: empty, too many, out of range, duplicate; exact maximum and single item are fine | Spec 1 | C-33, C-34, C-35, C-36, C-37 | Contract | InvalidSelection, TooManySelections, InvalidSelection, DuplicateSelection; valid ballots accepted | `cd tests && npm run test:contract -- -t "C-33"` |
| A refused ballot changes nothing | Spec 1 | C-38 | Contract | Counts zero, hasVoted false, member can vote again with a valid ballot | `cd tests && npm run test:contract -- -t "C-38"` |
| getCounts can be read while voting is open | Spec 1 | C-39 | Contract | Live counts returned | `cd tests && npm run test:contract -- -t "C-39"` |
| **Smart contract: life cycle (project-flow checks F5 to F7)** | | | | | |
| openProposal moves DRAFT to OPEN, event emitted; not twice | PDF s9 | C-40, C-41 | Contract | State 1 and ProposalOpened; second call InvalidState | `cd tests && npm run test:contract -- -t "C-40"` |
| Only the Project Manager can open, close, finalise or mark failed | Spec 1 | C-42 | Contract | NotProjectManager for each call | `cd tests && npm run test:contract -- -t "C-42"` |
| Close, finalise and markFailed are refused in DRAFT | PDF s8 (Proposal state) | C-43 | Contract | InvalidState | `cd tests && npm run test:contract -- -t "C-43"` |
| Close one second before the end time is refused (boundary) | Spec 1 | C-44 | Contract | VotingStillOpen | `cd tests && npm run test:contract -- -t "C-44"` |
| Close exactly at the end time works (boundary), not twice | Spec 1 | C-45, C-46 | Contract | State CLOSED, ProposalClosed emitted; second close InvalidState | `cd tests && npm run test:contract -- -t "C-45"` |
| F5 Cannot finalise before voting closes | PDF s16 | C-50, C-51 | Contract | InvalidState while OPEN, also after the end time if not closed yet | `cd tests && npm run test:contract -- -t "C-50"` |
| F6 Quorum failure blocks finalisation | PDF s16, s9 | C-52, C-80 | Contract | QuorumNotMet; state stays CLOSED | `cd tests && npm run test:contract -- -t "C-52"` |
| F6 markFailed after a missed quorum | Spec 1 | C-53, C-80 | Contract | State FAILED, ProposalFailed(ballots, quorum); a failed proposal can never be finalised | `cd tests && npm run test:contract -- -t "C-53"` |
| markFailed refused when the quorum was met; refused outside CLOSED | Spec 1 | C-54, C-55, C-81 | Contract | QuorumMet; InvalidState | `cd tests && npm run test:contract -- -t "C-54"` |
| Exactly the quorum is enough | Spec 1 | C-56 | Contract | Finalise succeeds | `cd tests && npm run test:contract -- -t "C-56"` |
| F7 Finalise stores exact counts, ballots and the result hash | PDF s10, s9 | C-57 | Contract | Counts [1,3,1,1]; resultHash equals keccak256(abi.encode(id, itemRefs, counts, ballots)) rebuilt in the test; event matches | `cd tests && npm run test:contract -- -t "C-57"` |
| F7 E-commerce ballots give the hand-calculated counts | PDF s10 | C-58 | Contract | Counts [0,3,3,2,3,1], ballots 4 | `cd tests && npm run test:contract -- -t "C-58"` |
| No quorum (0) allows finalising with zero ballots | Spec 1 | C-59 | Contract | All counts zero | `cd tests && npm run test:contract -- -t "C-59"` |
| Finalised proposal is final | Spec 1 | C-60 | Contract | finalise, markFailed, close and vote all revert InvalidState | `cd tests && npm run test:contract -- -t "C-60"` |
| getResult only in FINALISED | Spec 1 | C-61 | Contract | InvalidState in DRAFT, OPEN, CLOSED and FAILED | `cd tests && npm run test:contract -- -t "C-61"` |
| Only the Project Manager can finalise | Spec 1 | C-62 | Contract | NotProjectManager | `cd tests && npm run test:contract -- -t "C-62"` |
| One-item proposal is refused | Spec 1; fixture single_item | C-82 | Contract | InvalidParameters | `cd tests && npm run test:contract -- -t "C-82"` |
| **Smart contract: decision record (project-flow check F9)** | | | | | |
| F9 Result and event can be read later by anyone, and match the transaction | PDF s13, s16 | C-70 | Contract | getResult through a wallet-less provider equals the event; tx hash found on chain | `cd tests && npm run test:contract -- -t "C-70"` |
| Different results give different hashes | Spec 1 | C-71 | Contract | Hashes differ | `cd tests && npm run test:contract -- -t "C-71"` |
| **Smart contract: what the compiled contract exposes** | | | | | |
| Compiled ABI equals shared/governanceAbi.ts | Spec 1 | C-90 | Contract | Same functions, events and errors | `cd tests && npm run test:contract -- -t "C-90"` |
| No ether, no tokens, no upgrade, only governance data | Spec 1; PDF s15 | C-91, C-92, C-93 | Contract | No payable function, no receive/fallback, no upgrade or token function, no string values in the ABI | `cd tests && npm run test:contract -- -t "C-91"` |
| Read functions work without a wallet | PDF s9 | C-94 | Contract | Plain provider can read | `cd tests && npm run test:contract -- -t "C-94"` |
| **Logic: ranking and sprint selection (project-flow checks F7 and F8)** | | | | | |
| F8 E-commerce example: ranking, build order, 16 points, Payment and Cart skipped | PDF s10 to s12; Spec 2; fixture ecommerce | L-01 | Logic | Ranking login, search, payment, cart, notifications, registration; build order registration, login, search, notifications; total 16; payment and cart DOES_NOT_FIT | `cd tests && npm run test:logic -- -t "L-01"` |
| Reasons and required-by information | Spec 2 rule 4 | L-02, L-05 | Logic | Registration REQUIRED_BY_OTHER (needed by login); every item has exactly one place and a plain sentence | `cd tests && npm run test:logic -- -t "L-02"` |
| Prerequisites come first and the build order is 1..n | PDF s11; Spec 2 rule 3 | L-03, L-52 | Logic | Every dependency has a lower order number | `cd tests && npm run test:logic -- -t "L-03"` |
| An item that does not fit is skipped and selection carries on | Spec 2 rule 3 | L-04 | Logic | Notifications selected although Payment above it was skipped | `cd tests && npm run test:logic -- -t "L-04"` |
| A whole dependency chain is pulled in by one top item | PDF s11; fixture dependency_chain | L-06, L-07 | Logic | Build order registration, login, cart, payment, notifications; 27 points; prerequisites REQUIRED_BY_OTHER with requiredBy | `cd tests && npm run test:logic -- -t "L-06"` |
| Zero votes and not needed means NO_VOTES, even if it would fit | Spec 2 rule 4 | L-08 | Logic | Search skipped NO_VOTES | `cd tests && npm run test:logic -- -t "L-08"` |
| F7 Ties keep candidate order; story points never change rank; exact fit allowed | Spec 2 rules 2 and 3; fixture tie | L-10, L-11 | Logic | Alpha, Beta selected (10 of 10 points), Gamma and Delta DOES_NOT_FIT | `cd tests && npm run test:logic -- -t "L-10"` |
| Changing the candidate order changes the tie order only | Spec 2 rule 2; fixture tie | L-12 | Logic | Ranking gamma, beta, alpha, delta; build order gamma, beta, delta | `cd tests && npm run test:logic -- -t "L-12"` |
| rankItems output shape; missing votes count as zero | logic-types.ts | L-13, L-14 | Logic | Ranks 1..n, votes descending | `cd tests && npm run test:logic -- -t "L-13"` |
| Circular dependency is reported and skipped | Spec 2 rules 4 and 5; fixture circular_dependency | L-20, L-24 | Logic | One CIRCULAR issue {a,b,c}; a, b, c and e skipped CIRCULAR_DEPENDENCY; d selected | `cd tests && npm run test:logic -- -t "L-20"` |
| Self dependency is reported | Spec 2 rule 5 | L-21 | Logic | SELF issue for x | `cd tests && npm run test:logic -- -t "L-21"` |
| Missing dependency is reported and skipped, also for items that need it | Spec 2 rules 4 and 5; fixture missing_dependency | L-22, L-25 | Logic | MISSING issue; a and b MISSING_DEPENDENCY; c selected | `cd tests && npm run test:logic -- -t "L-22"` |
| Clean project has no dependency issues | Spec 2 rule 5 | L-23 | Logic | Empty list | `cd tests && npm run test:logic -- -t "L-23"` |
| Item bigger than the sprint is TOO_LARGE; an item needing it does not fit | Spec 2 rule 4; fixture item_too_large | L-30 | Logic | big TOO_LARGE, wrapper DOES_NOT_FIT, mid and small selected, total 8 | `cd tests && npm run test:logic -- -t "L-30"` |
| One-item project (fits, too large, no votes) | Spec 2; fixture single_item | L-31, L-32 | Logic | Selected / TOO_LARGE / NO_VOTES | `cd tests && npm run test:logic -- -t "L-31"` |
| Quorum-fixture counts give the expected sprint | fixture quorum_not_reached | L-33 | Logic | Build order checkout, search; total 8 | `cd tests && npm run test:logic -- -t "L-33"` |
| Zero capacity selects nothing | Spec 2 | L-34 | Logic | No selected items, no crash | `cd tests && npm run test:logic -- -t "L-34"` |
| F7 Ballots to counts; contract counts to votes | Spec 2; logic-types.ts | L-40, L-41, L-42, L-43 | Logic | Counts [0,3,3,2,3,1]; bigint accepted; same sprint as the fixture | `cd tests && npm run test:logic -- -t "L-40"` |
| Deterministic, input not changed, totals add up, never over capacity | Spec 2 | L-50, L-51 | Logic | Same output twice; totals equal sum of selected points | `cd tests && npm run test:logic -- -t "L-50"` |
| **API: accounts, wallets and invitations** | | | | | |
| Health and configuration | Spec 3 | A-01, A-02 | API | chainId 31337, contract address, devWalletEnabled | `cd tests && npm run test:api -- -t "A-01"` |
| Sign-up, duplicate email, validation, login, wrong password, /me | Spec 3 | A-03, A-04, A-05, A-06, A-07, A-08 | API | 201/409/400/200/401; no password in any answer | `cd tests && npm run test:api -- -t "A-03"` |
| DEV_WALLET controls the Dev wallet flag; the development mailbox is closed in production | Spec 3 | A-16, A-17 | API | devWalletEnabled false; /dev/mailbox 404 in production | `cd tests && npm run test:api -- -t "A-16"` |
| Passwords are stored as bcrypt hashes | Spec 3 | A-09 | API | Hash in the database starts with $2 | `cd tests && npm run test:api -- -t "A-09"` |
| Wallet link: nonce format, signature check, single-use nonce, login needed | Spec 3 | A-10, A-11, A-12, A-13, A-14, A-15 | API | Checksummed address stored; bad signature and replay refused | `cd tests && npm run test:api -- -t "A-10"` |
| Invitation: link, 72 h expiry, mailbox, only the SHA-256 hash stored, limited public view | PDF s4; Spec 3 | A-20, A-21, A-22, A-23 | API | inviteUrl with token; token_hash is 64 hex characters; public view has 5 fields | `cd tests && npm run test:api -- -t "A-20"` |
| Member sets own password; PM never sees it; link single use; unknown, expired, short password, existing email | PDF s4; Spec 3 | A-24, A-25, A-26, A-27, A-28, A-29, A-30 | API | TEAM_MEMBER created; member list has no password data; 404/410/400/409 as specified | `cd tests && npm run test:api -- -t "A-24"` |
| Only the PM can invite; outsiders get 404 | Spec 3 | A-31 | API | 403 for member, 404 for outsider | `cd tests && npm run test:api -- -t "A-31"` |
| **API: access, backlog, sprints and proposal creation** | | | | | |
| A user never sees another project (404, not 403); login needed; role checks; error body shape | Spec 3 | A-40, A-41, A-42, A-43, A-44, A-45 | API | 404 for outsiders; 403 for members on PM routes; { error: { code, message } } | `cd tests && npm run test:api -- -t "A-40"` |
| Backlog items: CRUD, story points 1..100, dependencies (no self, no cycle, same project), replace and clear | Spec 3; PDF s5 | A-50, A-51, A-52, A-53, A-54, A-55, A-56, A-57 | API | Valid values accepted, invalid refused with 400 | `cd tests && npm run test:api -- -t "A-50"` |
| Deleting an item used by a proposal never gives a server error | Spec 3 | A-58 | API | Clean 2xx or 4xx answer | `cd tests && npm run test:api -- -t "A-58"` |
| Weird input does not cause a server error; text is stored as plain text | Spec 3 (zod validation) | A-59 | API | No 5xx; users table still there | `cd tests && npm run test:api -- -t "A-59"` |
| Sprints: create, list, change, capacity must be a positive whole number | PDF s6; Spec 3 | A-60 | API | 201/200 and 400 for bad capacity | `cd tests && npm run test:api -- -t "A-60"` |
| New proposal is DRAFT_DB with ordered candidates, item refs and eligible voters | PDF s7; Spec 3 | A-70, A-71 | API | Positions 0..5; itemRef = keccak256(item id); 5 voters with wallets | `cd tests && npm run test:api -- -t "A-70"` |
| NO_ELIGIBLE_VOTERS; candidate count, selections, times, quorum, own-project items | Spec 3 | A-72, A-73, A-74 | API | 400 for each invalid proposal | `cd tests && npm run test:api -- -t "A-72"` |
| Counts hidden before voting closes; outsiders get 404 for proposal, sync and decision | Spec 3 | A-75, A-76 | API | counts null while DRAFT_DB | `cd tests && npm run test:api -- -t "A-75"` |
| Candidate data is a frozen copy | Spec 3 | A-77 | API | Renamed and re-pointed item does not change the proposal | `cd tests && npm run test:api -- -t "A-77"` |
| **API: governance flow against a real chain (project-flow checks F1, F5 to F9)** | | | | | |
| Sync links the API proposal to the chain proposal; idempotent | Spec 3 | A-80, A-81 | API | onchainId and createTxHash saved, status DRAFT; repeat call gives identical answer | `cd tests && npm run test:api -- -t "A-80"` |
| Open, vote, close, finalise are read back correctly | Spec 3 | A-82, A-83, A-84, A-85, A-86 | API | OPEN; 4 ballots with hasVoted flags; AlreadyVoted on chain; close early refused; CLOSED shows counts [0,3,3,2,3,1] | `cd tests && npm run test:api -- -t "A-82"` |
| F8 After finalise the decision has the expected sprint | PDF s12; Spec 3 | A-87 | API | Ranking, build order, 16 of 20 points, skipped reasons, registration REQUIRED_BY_OTHER | `cd tests && npm run test:api -- -t "A-87"` |
| F9 Decision is linked to the chain record | PDF s13, s16 | A-88, A-89 | API | resultHash equals the chain; on-chain id; finalTxHash equals the finalise transaction | `cd tests && npm run test:api -- -t "A-88"` |
| F9 History lists the decision, newest first; sync again does not duplicate | PDF s13; Spec 3 | A-90, A-91, A-103 | API | One entry per decision, newest first | `cd tests && npm run test:api -- -t "A-90"` |
| Several syncs at the same moment leave one decision | Spec 3 (idempotent sync) | A-104 | API | Five parallel syncs all answer 200; one history entry | `cd tests && npm run test:api -- -t "A-104"` |
| Outsiders cannot read decision or history | Spec 3 | A-92 | API | 404 | `cd tests && npm run test:api -- -t "A-92"` |
| F6 Quorum not reached: CLOSED then FAILED, no decision, not in history | PDF s9, s16 | A-100, A-101, A-102 | API | Chain refuses finalise; API shows FAILED with counts and no decision | `cd tests && npm run test:api -- -t "A-100"` |
| Sync safety: unknown or wrong transaction, reused transaction, tampered proposal, chain down | Spec 3 | A-110, A-111, A-112, A-113, A-114 | API | 400 / 400 / 409 / 409 / 502 CHAIN_UNAVAILABLE | `cd tests && npm run test:api -- -t "A-110"` |
| The back end never holds private keys or sends transactions | Spec 3; PDF s9 | A-120 | API | No wallet, signer or send call in backend/src | `cd tests && npm run test:api -- -t "A-120"` |
| **End-to-end: the real system in a browser** | | | | | |
| F1 to F9 in one run: PM login, proposal, on chain, open, four members vote, fast-forward, close, finalise, history | PDF s2; Spec 4 (Flow) | E-01 | E2E | Counts match, sprint backlog 16 of 20 points, history shows create and finalise tx hashes, result hash and on-chain id, all found on the chain | `cd tests && npm run test:e2e -- -g "E-01"` |
| Members cannot see PM buttons, cannot vote twice, close before the end time gives a plain message | PDF s8; Spec 4 | E-01 | E2E | No pm-actions for members; vote form gone after voting; Failed with plain text | `cd tests && npm run test:e2e -- -g "E-01"` |
| A member who did not vote can read result and history | PDF s13 | E-02 | E2E | Result and history entry visible | `cd tests && npm run test:e2e -- -g "E-02"` |
| A member cannot create proposals | PDF s14 | E-03 | E2E | No proposal form | `cd tests && npm run test:e2e -- -g "E-03"` |
| Wrong password gives a plain error | Spec 4 | E-10 | E2E | Error shown, still on the login page | `cd tests && npm run test:e2e -- -g "E-10"` |
| Invitation by the PM, password chosen by the member, single use link | PDF s4 | E-11 | E2E | Member joins; second use shows invalid; no password on the PM page | `cd tests && npm run test:e2e -- -g "E-11"` |
| F6 Quorum failure in the browser | PDF s9, s16 | E-20 | E2E | Finalise refused with a plain message mentioning quorum; mark failed; no result; not in history | `cd tests && npm run test:e2e -- -g "E-20"` |
| Phone width | Spec 4 | E-30 | E2E | No sideways scrolling at 375 px | `cd tests && npm run test:e2e -- -g "E-30"` |
| Accessibility basics: labels, names, contrast and other WCAG 2 A and AA rules checked by axe-core on all main pages | Spec 4 (WCAG basics) | E-31 | E2E | No serious or critical axe violations | `cd tests && npm run test:e2e -- -g "E-31"` |
| Keyboard use: the login form works with Tab and Enter only | Spec 4 (WCAG basics) | E-32 | E2E | Login succeeds without the mouse | `cd tests && npm run test:e2e -- -g "E-32"` |

"Spec n" means section n of the project specification. "PDF sN" means section N of the project flow document.

## 4. Extra fixtures

| File | Purpose | Hand-calculated result |
|---|---|---|
| `ecommerce.json` | The example in the project flow (given) | build order registration, login, search, notifications; 16 points |
| `ecommerce_ballots.json` | The same result as real ballots from four members | counts [0,3,3,2,3,1]; ballots 4, quorum 4 |
| `tie.json` | Equal votes; also the same items in a different candidate order | alpha, beta (10 of 10); reordered: gamma, beta, delta (8) |
| `circular_dependency.json` | a -> b -> c -> a, an item that needs a, and a self dependency | only d selected; cycle {a,b,c}; SELF x |
| `missing_dependency.json` | A dependency on an item that is not a candidate | only c selected |
| `quorum_not_reached.json` | 5 voters, quorum 3; 2 ballots (fails) and 3 ballots (reaches it) | counts [1,2,1,0] and [1,3,1,1]; sprint checkout, search |
| `single_item.json` | One item: fits, too large, no votes | selected / TOO_LARGE / NO_VOTES |
| `item_too_large.json` | An item bigger than the sprint and an item that needs it | big TOO_LARGE, wrapper DOES_NOT_FIT, mid and small selected |
| `dependency_chain.json` | Payment pulls Cart, Login and Registration into the sprint | registration, login, cart, payment, notifications; 27 points |

## 5. Known interpretations

- The PDF says "stop when sprint capacity would be exceeded". The project specification deliberately changes this to "skip the item and carry on", because "stop" would select nothing on the PDF's own example. The tests follow this rule (test L-04).
- An item that depends on an item in a circular dependency is expected to be skipped with the reason CIRCULAR_DEPENDENCY. The fixture note explains why this reading was chosen.
- An item that would fit alone but needs a prerequisite that is too large is expected to be DOES_NOT_FIT (TOO_LARGE is for an item that alone is bigger than the capacity).
- The API integration tests use a second back end on port 4100 and a separate Hardhat node on port 8546, so they never disturb a running demo on ports 4000 and 8545. They use the database `sprintballot_test` as agreed and empty it at the start of each run.

## 6. Mutation check (extra)

The contract was tested with 20 intentional single-rule faults (mutants, for example "a member can vote twice" or "finalise ignores the quorum") against the contract requirement tests. A mutant is "killed" when at least one test fails. The result is stored in `docs/results/mutation.json` and shown in TEST_RESULTS.md.

