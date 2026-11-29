# Front end

## What was built
A web application in Next.js (App Router), React and TypeScript, served on port 3000. It has every page of the specification: login, sign-up, accept-invitation, dashboard, project overview, team, backlog, sprints, proposals (list and create form), the proposal page and the governance history. The Project Manager and the Team Member see different controls on the same pages. The Project Manager creates the proposal, puts it on the chain, opens voting, closes it and finalises it (or marks it failed). Every voter, a Team Member or the Project Manager, ticks items and signs a vote. The results block shows the vote counts, the ranking, the sprint backlog in build order, the reason for every item that was added or skipped, and the blockchain record (on-chain id, result hash, transaction hashes). The history page lists every finalised decision with those references.

## Key design decisions
- **The chain is the source of truth, the browser only signs.** The front end never holds secrets for real users. It sends transactions with the user's wallet (ethers v6) and then asks the back end to read the chain (`POST /proposals/:id/sync`). Everything shown comes from the API.
- **Wallet abstraction.** One small interface (`WalletSession`) has three implementations: MetaMask (`window.ethereum`, switches to chain 31337), the Dev wallet (an ethers `Wallet` made from the public Hardhat test mnemonic, talking to the node in `/config.rpcUrl`, only offered when `/config.devWalletEnabled` is true) and a fake wallet for mock mode. A Dev tools box fast-forwards the test chain (`evm_increaseTime` and `evm_mine`). Default start and end times of a proposal come from the chain's latest block time, never from the computer clock.
- **Transaction states in plain words.** Every transaction shows Waiting for wallet, Waiting for confirmation, Confirmed or Failed, with the hash.
- **Deleting a project.** The Project Manager sees a trash button on each project card of the dashboard. It asks for confirmation (naming the project and saying that it cannot be undone), then deletes the project and its data and shows a toast. The button is disabled, with the reason, when a proposal of the project is on the blockchain, because records on the blockchain cannot be removed.
- **Toast notifications.** A failed transaction, a failed chain read and the "vote recorded" message pop up as small toasts (top right, below the header) instead of boxes inside the page. They close by themselves (errors after 10 seconds, success after 5), stay while the mouse is over them, can be closed with a button and are announced to screen readers (errors as alerts). Progress ("Waiting for wallet", "Confirmed") stays inside the page.
- **Plain-language errors.** All 13 custom errors of the contract are mapped to sentences (for example `AlreadyVoted` becomes "You have already voted on this proposal."). The error name is found from the ethers revert object, from the raw revert data that MetaMask returns, or from the message text. A unit test checks that every error in the ABI has a sentence.
- **Mock mode.** With `NEXT_PUBLIC_MOCK=true` the pages use an in-browser fake API, saved in localStorage, and a pretend chain that follows the same contract rules and throws the same error names. This allowed the whole interface to be built and tested before the back end existed. The sample data is the e-commerce example.
- **Simple and readable.** Plain CSS, system fonts (no downloads at build time), small components, short comments. Types of the sprint plan come from `@sprintballot/logic` as type-only imports, so none of its code is in the browser.
- **Phone friendly and accessible.** One column layout on narrow screens, tabs and tables scroll inside their own box, buttons are at least 44 px high, every input has a label, errors are announced (`role="alert"`), keyboard focus is clearly visible, there is a skip link, and colours keep good contrast. Vote and status information never relies on colour alone.
- **Test ids.** Important controls carry `data-testid`; the full list is in `frontend/TESTIDS.md`.

## How to run
```
cd frontend
npm install
npm run dev          # port 3000, needs the back end on port 4000
npm run mock         # port 3000, no back end needed (fake API and wallet)
npm run build && npm start
npm test             # unit and component tests (Vitest + React Testing Library)
npm run typecheck
```
Settings: `NEXT_PUBLIC_API_URL` (default `http://localhost:4000/api`) and `NEXT_PUBLIC_MOCK`. In mock mode log in as `moeez@example.com` or `arjun@example.com` with `Passw0rd!`.

## What was checked
- 104 unit and component tests pass in 9 files: error mapping, Hardhat account derivation, the pretend chain (a pass and a fail case for each contract rule), the sprint example from the fixture, the mock API, the vote form, the status box, the Project Manager buttons, the results block, and pages as Project Manager and Team Member (create on chain, open, close too early, vote, double vote, wrong wallet, quorum failure, finalise, backlog and dependency loop, invitations, create form defaults).
- `npm run build` and `tsc --noEmit` pass.
- Against the real back end, Hardhat node and contract: the full flow in a browser (create proposal, create on chain, open, five members vote with Dev wallets, fast-forward, close, finalise) gave the expected sprint (Registration, Login, Search, Notifications, 16 points, Payment and Cart skipped as "does not fit") and the history shows the result hash and both transaction hashes. Closing early and finalising without quorum showed the plain error sentences decoded from the real contract. Invitation, accept page and wallet linking with a signed message worked.

## Known limits
- MetaMask support is written but was not tried (no MetaMask in the sandbox).
- Mock mode contains its own small copy of the sprint rules; the real decision is always made by the back end.
- Votes are shown only after voting is closed, as the API hides counts earlier. The chain itself is public.
- The Dev wallet and Dev tools exist only for a local test chain and appear only when the back end allows it.
- `npm audit` reports issues in development tools (Vitest, PostCSS inside Next 15). They are not part of the code that runs in users' browsers and were left as they are for this local prototype.
