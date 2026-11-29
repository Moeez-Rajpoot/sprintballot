# Screenshots of the full system browser test

These 33 pictures were taken by the automated test `../walkthrough.spec.js` while it ran the whole demo journey in real Google Chrome, on the real system (real web pages, back end, database, blockchain and smart contract, not mock mode). Last run: 2026-11-29, 5 tests passed, 0 failed (the 13 steps of the journey run inside 4 of those tests, and the failure path is the 5th).

Each picture is a full-page screenshot, taken right after the step finished. The number at the start of the file name is the order in which it was taken. The name after it tells you the step.

These pictures are evidence of the **automated** run. They are not manual testing.

**The people in the pictures**
- **Moeez** is the Project Manager (blockchain account #0).
- **Arjun, Ridam, Amrit and Saeed** are the four team members (blockchain accounts #1 to #4).
- Their email addresses are `moeez@gmail.com`, `arjun@gmail.com`, `ridam@gmail.com`, `amrit@gmail.com` and `saeed@gmail.com`. They are made-up addresses, and no real email is sent (the test uses the dev mailbox).
- The dates in the pictures are the date of the run. The test moves the clock of the test blockchain forward, so "Chain clock" can be ahead of the real time.

**The items of the project "E-Commerce Application" (Sprint 1, capacity 20 points)**
User Registration 3 points, Login 5 (needs Registration), Product Search 5, Shopping Cart 8 (needs Login), Payment 8 (needs the Cart, Login and Registration), Notifications 3.

---

## Part 1: the main journey (pictures 01 to 25)

### Step 1: the Project Manager logs in and opens the project

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `01-step01-login-page.png` | The login page before anybody has logged in | The "Welcome back" form with email and password | The page opens |
| `02-step01-dashboard-after-login.png` | The dashboard right after the Project Manager logged in | The blue banner "Welcome, Moeez." with "1 Project" and "1 As PM". Under "Your projects", one card "E-Commerce Application" with the badge "PROJECT MANAGER" and the link "Open". The name "Moeez" is in the top bar | Logging in with the real back end works and leads to `/dashboard` |
| `03-step01-project-overview.png` | The overview page of the project | The title "E-Commerce Application" and the badge "Project Manager" | The project page shows the right title |

### Step 2 and 3: the backlog and the team

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `04-step02-backlog-six-items.png` | The Backlog tab | The heading "6 items · 32 story points" and the chips "32 pts total", "2 easy", "4 medium". Six items, each with a points circle (3, 5, 5, 8, 8, 3), a difficulty tag (Easy or Medium) and, where there is one, "Needs first:" with the items it depends on: Login needs User Registration, Shopping Cart needs Login, Payment needs User Registration, Login and Shopping Cart | Exactly 6 items are listed |
| `05-step03-team-five-members.png` | The Team tab | 5 member cards: Moeez (Project Manager), Arjun, Ridam, Amrit and Saeed (Team Members). Each card has a green tick with a shortened wallet address. The text "5 members · 5 wallets linked" | 5 members, all 5 with a linked wallet, and Arjun and Saeed are in the list |

### Step 4: the Project Manager creates the proposal

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `06-step04-wallet-connected.png` | The Proposals tab with the wallet connected | The bar at the top says "Dev wallet Account #0 (Project Manager)" with a green dot and the shortened address | The Project Manager connects test account #0 |
| `07-step04-proposal-form-filled.png` | The "New proposal" form, filled in but not saved yet | Title "Sprint 1 backlog vote". All 6 items ticked. The "Order of candidates" list in the order Registration, Login, Search, Cart, Payment, Notifications (this order breaks ties). "Items each voter may pick" is 3. Quorum is 4. Start and end dates are filled in (24 hours apart). The blue hint says one voter who picks 3 items can cover the whole capacity | The form accepts the choices |
| `08-step04-proposal-saved-as-draft.png` | The page of the new proposal | The badge "Draft (not on chain yet)" and the progress line with the first step active | The proposal is saved with the status "Draft (not on chain yet)" |

### Step 5 and 6: the proposal goes onto the blockchain and is opened

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `09-step05-created-on-chain.png` | After the button "Create on chain" | The badge "Created on chain", the progress line one step further, a green box "Create on chain: Confirmed" with the transaction hash, and "On-chain id 1" | The transaction was confirmed by the blockchain and the back end linked the proposal to it |
| `10-step06-voting-open.png` | After the button "Open voting" | The badge "Voting open" and a green "Open voting: Confirmed" box | The status becomes "Voting open" |

### Step 7: the four team members vote (each in their own browser window)

For every member, the test opens a new browser window, logs in as that person, connects that person's own blockchain account, ticks three items and signs the vote. There are two pictures per person: before and after.

| Picture | Who | What it shows | What to look for |
|---|---|---|---|
| `11-step07-arjun-ticked-items.png` | Arjun (account #1) | His vote form with the items ticked, before pressing the button | Login, Product Search and Payment ticked, "3 of 3 chosen" |
| `12-step07-arjun-vote-recorded.png` | Arjun | After the vote | The toast "Your vote was recorded on the blockchain", a green box "Vote: Confirmed" with the transaction hash, "You have already voted on this proposal. Thank you.", and in the voters list only Arjun is marked "Voted" (turnout 1 of 5) |
| `13-step07-ridam-ticked-items.png` | Ridam (account #2) | Before voting | Login, Product Search and Shopping Cart ticked |
| `14-step07-ridam-vote-recorded.png` | Ridam | After the vote | Vote confirmed, "already voted", turnout 2 of 5 |
| `15-step07-amrit-ticked-items.png` | Amrit (account #3) | Before voting | Login, Payment and Shopping Cart ticked |
| `16-step07-amrit-vote-recorded.png` | Amrit | After the vote | Vote confirmed, "already voted", turnout 3 of 5 |
| `17-step07-saeed-ticked-items.png` | Saeed (account #4) | Before voting | Product Search, Payment and Notifications ticked |
| `18-step07-saeed-vote-recorded.png` | Saeed | After the vote | Vote confirmed, "already voted", turnout 4 of 5 (quorum 4 reached) |

What the test checks for each person: the message "You have already voted on this proposal" appears after the vote, which means the blockchain accepted it. The vote is signed with that person's own account, and the page never shows what the others chose.

### Step 8: closing too early is refused

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `19-step08-four-ballots-counts-hidden.png` | The Project Manager's page after refreshing from the blockchain | Turnout "4 of 5 voted · quorum 4". Arjun, Ridam, Amrit and Saeed are "Voted", Moeez is "Not voted yet". The blue note "Vote counts stay hidden until voting is closed" | The back end sees 4 ballots, and the counts are hidden while voting is open |
| `20-step08-close-too-early-refused.png` | After the Project Manager pressed "Close voting" too early | A red message at the top right: "Close voting: Failed. Voting is still open. The proposal can only be closed after its end time." The badge still says "Voting open" | The blockchain refuses (`VotingStillOpen`), the page explains it in plain words, and nothing changed |

### Step 9: the clock is moved forward and the voting is closed

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `21-step09-voting-closed-vote-counts.png` | After "Dev: jump to just after the end time" and "Close voting" | The badge "Voting closed" and the table "Vote counts": User Registration 0, Login 3, Product Search 3, Shopping Cart 2, Payment 3, Notifications 1 | The status is "Voting closed" and all six counts are exactly as expected |

### Step 10 to 12: the result is finalised

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `22-step10-finalised-sprint-plan.png` | After "Finalise result" | The badge "Finalised" and the box "Finalise: Confirmed". The section "Results" with "Sprint plan: 16 of 20 story points used (80% of capacity)", the vote counts, the ranking (Login, Product Search, Payment, Shopping Cart, Notifications, User Registration) and the "Sprint backlog" in build order: 1 User Registration ("Needed by another item"), 2 Login, 3 Product Search, 4 Notifications (the last three "Chosen by votes"). Each item has a sentence that explains why | Exactly 4 items in this order, total 16 points, capacity 20, and Registration is marked "Needed by another item" |
| `23-step11-items-that-do-not-fit.png` | The part "Not in the sprint" of the results | Payment and Shopping Cart, each with the badge "Does not fit" and a sentence that says how many points they would need and how many were left (7 of 20) | Exactly 2 skipped items (Payment and Shopping Cart), both with the reason "Does not fit" |
| `24-step12-result-hash-and-transactions.png` | The part "Blockchain record" at the bottom of the results | On-chain proposal id, the result hash, the create transaction and the finalise transaction, all written as `0x...` | The result hash and both transaction hashes are shown |

### Step 13: the history

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `25-step13-history.png` | The History tab | One finished decision: "Sprint 1 backlog vote" | Exactly 1 entry in the history, with the right title |

---

## Part 2: the failure path (pictures 26 to 33)

A second proposal for the same project, with a quorum of 4, where only one person votes. It shows what happens when too few people vote.

| Picture | What it shows | What to look for | What the test checks |
|---|---|---|---|
| `26-failure01-second-proposal-form.png` | The form of the second proposal, filled in | Title "Will not reach the quorum", two items (Login and Product Search), "Items each voter may pick" 2, quorum 4, and the end date set 10 days ahead (needed because the first proposal moved the blockchain clock forward by about a day) | The form accepts the choices |
| `27-failure02-second-proposal-open.png` | The second proposal after it was put on the blockchain and opened | The badge "Voting open", with "On-chain id 2" | Create on chain and Open voting both work for the second proposal |
| `28-failure03-arjun-ticked-items.png` | Arjun's vote form for the second proposal | Only "Login" ticked | Arjun is the only person who will vote |
| `29-failure03-arjun-vote-recorded.png` | After Arjun's vote | "Your vote was recorded on the blockchain" and "You have already voted" | The vote is accepted |
| `30-failure04-closed-only-one-ballot.png` | The Project Manager's page after closing the voting | The badge "Voting closed" and the text "1 of 4 required ballots were cast. The quorum is not met, so the result cannot be finalised. Mark the proposal as failed." with the two buttons "Finalise result" and "Mark as failed" | The status is "Voting closed" with only 1 ballot |
| `31-failure05-finalise-refused-quorum-not-met.png` | After the Project Manager pressed "Finalise result" anyway | A red message: "Finalise: Failed. Not enough people voted (quorum not met), so the result cannot be finalised. You can mark the proposal as failed instead." | The blockchain refuses (`QuorumNotMet`) and the page explains it in plain words |
| `32-failure06-marked-as-failed.png` | After "Mark as failed" | The badge "Failed (quorum not met)" and the failed notice. No sprint plan is made | The status is "Failed (quorum not met)" and the failed notice is shown |
| `33-failure07-history-only-first-proposal.png` | The History tab again | Still only one entry: the first proposal "Sprint 1 backlog vote". The failed proposal is not in the history | Exactly 1 entry in the history |

---

## How to make the pictures again
Run `npm run test:browser` from `Testing/system/`. The old `.png` files are replaced by new ones, and this README stays. To watch the test while it runs, set `$env:HEADED=1` first.
