# data-testid reference (for Playwright and Testing Library)

Use `page.getByTestId('...')`. A name in the table is a single element unless the note says "one per row".
Elements that repeat carry `data-title` or `data-position` so a test can pick one.

## Everywhere (header, wallet bar, dev tools)
| Test id | What it is |
|---|---|
| `nav-dashboard`, `logout`, `user-name` | Header link to projects, Log out button, name of the logged-in user |
| `mock-banner` | Yellow banner shown only in mock mode |
| `wallet-status` | Text "No wallet connected." or "Wallet connected: ..." |
| `wallet-connect-metamask` | Button: connect MetaMask |
| `dev-account-select` | Select of the 20 Hardhat accounts (value = account index 0 to 19), only when `/config.devWalletEnabled`. Named after the demo team: #0 Project Manager, #1 Arjun, #2 Ridam, #3 Amrit, #4 Saeed. Any account can be linked to any login |
| `wallet-connect-dev` | Button: use the selected Dev wallet account |
| `wallet-address` | Short address of the connected wallet (full address in the `title` attribute) |
| `wallet-disconnect` | Button: disconnect the wallet |
| `wallet-link` | Button: link the connected wallet to the account (sign a message). Only shown when the wallet is not linked yet |
| `wallet-link-message`, `wallet-link-error` | Toasts after linking: success, or the reason it failed |
| `wallet-mismatch`, `wallet-error` | Warning that the wallet is not the linked one; wallet connection error |
| `devtools-toggle` | Summary of the Dev tools box (box is open by default) |
| `devtools-chain-time`, `devtools-chain-seconds` | Latest block time, formatted and as unix seconds |
| `devtools-seconds` | Number input: seconds to fast-forward (default 3600) |
| `devtools-ffwd`, `devtools-ffwd-hour`, `devtools-ffwd-day` | Fast-forward by the typed seconds, by 3600, by 86400 (`evm_increaseTime` + `evm_mine`) |
| `devtools-message`, `devtools-error` | Result text |
| `loading`, `empty-state`, `error-message`, `config-error` | Loading text, empty list text, generic error box, /config failed |

## Auth pages
| Test id | What it is |
|---|---|
| `login-email`, `login-password`, `login-submit`, `login-error`, `link-signup` | Login form |
| `mock-accounts` | Demo account hint (mock mode only) |
| `signup-name`, `signup-email`, `signup-password`, `signup-submit`, `signup-error` | Sign-up form (creates a Project Manager) |
| `invite-project`, `invite-email` | Project name and email shown on `/accept-invite` |
| `invite-existing` | Text on `/accept-invite` for a person who already has an account (one password field, no repeat field, button "Join the project") |
| `invite-existing-note` | Note on the Team page after inviting somebody who already has an account |
| `invite-password`, `invite-password-repeat`, `invite-submit`, `invite-error` | Accept-invitation form |
| `invite-invalid` | Message for a missing, unknown, used or expired link |

## Dashboard and project frame
| Test id | What it is |
|---|---|
| `project-list`, `project-card` (one per project), `project-link`, `project-role` | Project list |
| `project-delete` | Trash button on a project card (Project Manager only). It is disabled, with the reason in its label, when the project has proposals on the blockchain |
| `delete-dialog`, `delete-dialog-confirm`, `delete-dialog-cancel`, `delete-dialog-backdrop` | The "Delete project?" dialog that opens when the trash button is clicked (it replaces the browser's own confirm box). Cancel has the focus at first; Escape or a click on the backdrop cancels |
| `project-deleted`, `project-delete-error` | Toasts after a delete: success, or the reason it failed |
| `new-project` | "New project" button on the dashboard. Only shown to manager accounts (`canCreateProjects`), never to team members |
| `empty-hint` | Text under "No projects yet." (different for a manager and a team member) |
| `project-name`, `project-description`, `project-create`, `project-error` | New project form (managers only) |
| `project-title`, `my-role` | Project name and role badge above the tabs |
| `tab-overview`, `tab-team`, `tab-backlog`, `tab-sprints`, `tab-proposals`, `tab-history` | Tabs |
| `overview-title`, `pm-view`, `member-view`, `stat-wallets` | Overview page: role views and the count of members with a wallet |
| `votes-waiting`, `votes-none`, `wallet-missing`, `pm-votes` | "Your votes" card on the overview (members, and the Project Manager as `pm-votes`) |

## Team
| Test id | What it is |
|---|---|
| `my-wallet-linked`, `my-wallet-missing` | Status of my own wallet |
| `member-table`, `member-row` (one per row), `wallet-linked`, `wallet-not-linked` | Members and wallet status badges |
| `invite-name`, `invite-email-input`, `invite-send`, `invite-form-error` | Invite form (Project Manager only) |
| `invite-result`, `invite-url` | The created invitation and its link |

## Backlog and sprints
| Test id | What it is |
|---|---|
| `item-list`, `item-row` (one per item), `item-name`, `item-story-points`, `item-dependencies` | Item list |
| `item-edit`, `item-delete` | Row buttons (Project Manager only) |
| `item-add-toggle` | Project Manager: shows or hides the new-item form (hidden until clicked) |
| `item-form` (new item), `item-edit-form` (edit), `item-title`, `item-description`, `item-points`, `item-deps`, `dep-option` (checkbox per other item, has `data-title`), `item-save`, `item-cancel`, `item-error` | Item form |
| `backlog-error` | Error when deleting |
| `sprint-list`, `sprint-row`, `sprint-name-text`, `sprint-capacity-text`, `sprint-edit` | Sprint list |
| `sprint-name`, `sprint-capacity`, `sprint-save`, `sprint-error` | Edit form of one sprint |
| `new-sprint-name`, `new-sprint-capacity`, `sprint-create`, `sprint-form-error` | Add sprint form |

## Proposals list and create form
| Test id | What it is |
|---|---|
| `proposal-list`, `proposal-card`, `proposal-link`, `proposal-status` | List (status text, for example "Voting open") |
| `vote-needed`, `vote-done` | "You have not voted yet" / "You have voted" in a list row |
| `proposal-add-toggle` | Project Manager: shows or hides the create form (hidden until clicked) |
| `proposal-form`, `proposal-form-error` | Create form (Project Manager only) |
| `proposal-title`, `proposal-sprint` | Title input, sprint select |
| `proposal-item-option` | Checkbox per backlog item (`data-title`). Candidate order = order of ticking |
| `proposal-order`, `proposal-order-row`, `proposal-move-up`, `proposal-move-down` | Order list with buttons |
| `proposal-max`, `proposal-quorum` | Number inputs (defaults: 3 and half of the voters, rounded up) |
| `capacity-hint` | Plain-English hint under the voting settings: can the picks per voter cover the sprint capacity? |
| `proposal-start`, `proposal-end` | `datetime-local` inputs, local time. Defaults: the chain's latest block time and 24 hours later. `fill('2026-10-16T09:30')` works |
| `proposal-create` | Save button (saves in the API, then opens the proposal page) |

## Proposal page
| Test id | What it is |
|---|---|
| `proposal-title-text`, `proposal-status` | Title, status badge. Texts: "Draft (not on chain yet)", "Created on chain", "Voting open", "Voting closed", "Finalised", "Failed (quorum not met)" |
| `stage-line` | The stage steps |
| `timeline`, `start-time`, `end-time`, `chain-now`, `ballots`, `quorum`, `max-selections`, `proposal-onchain-id` | Timeline and rules |
| `proposal-refresh` | Button: sync from chain |
| `devtools-ffwd-to-end` | Dev only, Project Manager, while OPEN: jump the chain clock to one second after the end time |
| `candidate-list`, `candidate` (`data-position`, `data-title`), `candidate-votes` | Candidates (votes only when counts are visible) |
| `voter-list`, `voter-row`, `voter-state` | Voters and "Voted" / "Not voted yet" |
| `pm-actions` | Project Manager box |
| `pm-create-onchain` (DRAFT_DB), `pm-open` (DRAFT), `pm-close` (OPEN), `pm-finalise` and `pm-mark-failed` (CLOSED) | Buttons. Only the one that fits the stage exists. They stay enabled before the end time so the chain error can be shown |
| `quorum-info`, `pm-done` | Text in the box |
| `vote-section`, `vote-form`, `vote-option` (`data-position`, `data-title`), `vote-count-hint`, `vote-submit` | Member voting form. At the maximum number of ticks the other boxes are disabled |
| `already-voted`, `not-a-voter`, `vote-needs-wallet`, `vote-wallet-mismatch`, `vote-window-warning`, `vote-not-open` | Messages around the form (`vote-notice` is now a toast, see below) |
| `tx-status` (attribute `data-phase` = `wallet`, `confirming`, `confirmed`, `failed`), `tx-phase` (text "Waiting for wallet", "Waiting for confirmation", "Confirmed", "Failed"), `tx-hash`, `tx-error` | Transaction progress, shown inside the page for the phases wallet, confirming and confirmed. A **failed** transaction is shown as a toast (`tx-failed`), and `tx-phase` ("Failed") and `tx-error` (the plain-language sentence) are inside that toast |
| `sync-error` | Toast: the back end sync failed (for example CHAIN_UNAVAILABLE) |
| `tx-failed`, `vote-notice`, `toast`, `toast-close` | Toast notifications (top right, below the header). `tx-failed` is a failed transaction, `vote-notice` the success message after a vote, `toast` the default id, `toast-close` the dismiss button. Errors last 10 seconds, success 5, and a toast stays while the mouse is over it |
| `counts-hidden` | "Vote counts stay hidden until voting is closed." |
| `vote-counts`, `count-row` (`data-title`), `count-votes` | Vote counts table |
| `failed-notice` | Shown when the proposal is FAILED |
| `decision-pending` | FINALISED but the back end has no decision yet |

## Results (proposal page when finalised, and the history page)
| Test id | What it is |
|---|---|
| `results`, `total-points`, `capacity` | Results block, used points and capacity |
| `ranking`, `ranking-row` (`data-title`) | Ranking, one row per item, in rank order |
| `sprint-backlog`, `sprint-item` (`data-title`), `sprint-reason`, `reason-detail` | Sprint items in build order with reason badge ("Chosen by votes" / "Needed by another item") and the sentence |
| `skipped-list`, `skipped-item` (`data-title`), `skip-reason`, `skip-detail` | Skipped items with reason ("Does not fit", "Too large", "No votes", "Circular dependency", "Missing dependency") |
| `chain-references`, `onchain-id`, `result-hash`, `create-tx-hash`, `final-tx-hash` | Blockchain record. Shows "Not recorded" when a value is missing |

## History
| Test id | What it is |
|---|---|
| `history-list`, `history-entry` (one per decision), `history-title`, `history-summary` | One card per finalised proposal, newest first. The reference ids above exist inside each entry, so scope with `history-entry` |
| `history-toggle` | Opens the details (votes, ranking, reasons) |

## Defaults a test should know
- Voting window default: starts at the latest block time, ends 24 hours later. Use `devtools-ffwd-to-end` or `devtools-ffwd-day`.
- The wallet choice is remembered in localStorage (`sprintballot.wallet`), the login token in `sprintballot.token`.
- Logging out and in as another user keeps the chosen wallet; click `wallet-disconnect` or pick another account in `dev-account-select`.
