# Full system browser tests

**Type of test:** automated full system tests in the real **Google Chrome** (driven by Playwright). Chrome opens the real web pages, which talk to the real back end, the real database, a real blockchain node and the deployed smart contract. It is NOT mock mode.

The Project Manager and each team member use their own browser window, and every vote is signed in the browser with that person's own blockchain account (the "Dev wallet" of the test accounts).

Everything uses its own ports, database and blockchain, so the demo can keep running: blockchain 8546 (demo 8545), back end 4200 (demo 4000), front end 3200 (demo 3000), database `sprintballot_test`.

**How to run:** `npm run test:browser` (from `Testing/system/`). Do not call `npx playwright test` directly, because the runner builds the blockchain and the database first. It takes about 1 minute plus the start-up time. Chrome runs without a visible window by default. To watch it, set `HEADED=1` first (PowerShell: `$env:HEADED=1`). PostgreSQL must be running on port 5433, `backend/`, `frontend/` and `Testing/contract/` must be installed, and Google Chrome must be installed on the computer.

**Last run:** 2026-11-29, in Google Chrome → **5 passed, 0 failed** (about 1 minute), with **33 screenshots** in `screenshots/`

## What we tested

| File | Tests | Result |
|---|---|---|
| `walkthrough.spec.js` | 5 | All passed |

The journey runs in four parts and a failure path. Each part has numbered steps that use the screens and buttons a person would use:

1. **Part 1: the Project Manager looks around.** Logs in and opens the project (step 1), the backlog shows the six items (step 2), and the team page shows 5 members, all with a linked wallet (step 3).
2. **Part 2: the proposal is created and opened.** The Project Manager connects wallet #0 and creates the proposal with 6 items in order, 3 picks and quorum 4 (step 4). "Create on chain" puts it on the blockchain (step 5). "Open voting" opens it (step 6).
3. **Part 3: voting and closing.** The four team members each vote from their own browser window: Arjun, Ridam, Amrit and Saeed (step 7). Closing too early is refused, the page explains why ("Voting is still open"), and the vote counts stay hidden (step 8). After "Dev: jump to just after the end time" the voting is closed and the counts appear: 0, 3, 3, 2, 3, 1 (step 9).
4. **Part 4: the result.** "Finalise result" builds the sprint plan: Registration, Login, Product Search, Notifications, 16 of 20 points, with Registration marked "Needed by another item" (step 10). Payment and the Shopping Cart are listed as "Does not fit" (step 11). The result hash and the transaction hashes are shown (step 12). The history lists the finished decision (step 13).
5. **The failure path.** A second proposal with quorum 4 and one voter. Finalising is refused ("Not enough people voted"), marking as failed works, the page shows the failed notice, and the history still has only the first proposal.

## Errors found
None in the system. While writing the test, one of my own checks was wrong (it matched an account name in the wallet dropdown instead of the team list). It was fixed in the test.

## Notes
- The people and the project are prepared through the back end (`seed.js`), so the browser steps start at the interesting part. Logging in, the team page, creating the proposal and every blockchain action in the journey are done through the real screens.
- The people use made-up addresses: `moeez@gmail.com`, `arjun@gmail.com`, `ridam@gmail.com`, `amrit@gmail.com` and `saeed@gmail.com`. No real email is sent.
- Sign-up in the browser is covered by the frontend security tests and the manual checklists.

## Screenshots (explained one by one in `screenshots/README.md`)
**For the full list, with what each of the 33 pictures shows, what to look for in it and what the test checks, read [screenshots/README.md](screenshots/README.md).**

Every step takes a picture of the whole page, saved in `screenshots/` and numbered in the order they were taken (a new run replaces the old pictures). They show the real screens at each moment of the journey:

| Pictures | What they show |
|---|---|
| `01` to `03` | Login page, dashboard after login, project overview |
| `04`, `05` | The backlog with six items, the team page with five members |
| `06` to `10` | Wallet connected, proposal form filled in, saved as a draft, created on chain, voting open |
| `11` to `18` | Each of the four team members: items ticked, then "vote recorded" |
| `19`, `20` | Four ballots with the counts hidden, and the "Voting is still open" refusal |
| `21` | Voting closed with the vote counts (0, 3, 3, 2, 3, 1) |
| `22` to `24` | The finalised sprint plan, the items that do not fit, the result hash and transaction hashes |
| `25` | The history |
| `26` to `33` | The failure path: the second proposal, one vote, closed, the "Not enough people voted" refusal, marked as failed, and the history with only the first proposal |

These pictures are taken by the automated test. They are evidence of the automated run, and they are not manual testing.
