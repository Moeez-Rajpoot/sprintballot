# Smart contract: BacklogGovernance

## What was built
`contracts/contracts/BacklogGovernance.sol` is the part of SprintBallot that decides whether a vote is valid and keeps the result. The Project Manager (PM) creates a proposal that lists backlog items. Team members vote. The contract checks every rule and stores the counts. It is about 200 lines of Solidity 0.8.24, built and tested with Hardhat 2 and ethers v6.

The contract stores only governance data: a hash for each backlog item (`keccak256` of the item's uuid), the list of voter addresses, vote counts, times and the proposal state. It stores no titles, emails or story points. It holds no ether, has no tokens and has no upgrade mechanism.

## The rules it enforces
- The PM address is fixed in the constructor. Only the PM can create, open, close, finalise or fail a proposal.
- A proposal has 2 to 32 items and 1 to 200 voters (no zero address, no repeats). `maxSelections` is between 1 and the number of items. The end time must be after the start time and in the future. The quorum cannot be larger than the number of voters (0 means no quorum). Anything else reverts with `InvalidParameters`.
- Life cycle: DRAFT (0) -> OPEN (1) -> CLOSED (2) -> FINALISED (3) or FAILED (4). A wrong step reverts with `InvalidState`.
- A vote needs state OPEN, a time inside `startTime <= now < endTime`, a voter on the list, and no earlier vote by the same address. A ballot picks 1 to `maxSelections` different candidates by position (0 to itemCount-1). Each picked item gets one vote ("capped approval voting").
- The PM can close only when `now >= endTime`. `finalise` needs enough ballots for the quorum and stores `resultHash = keccak256(abi.encode(id, itemRefs, counts, ballots))`. `markFailed` is allowed only when the quorum was not reached.
- `getResult` works only after FINALISED. `getCounts` works at any time, because everything on a public chain is visible anyway.

Each failure has its own custom error (for example `AlreadyVoted`, `OutsideVotingWindow`, `QuorumNotMet`), so the user interface can show a plain-language message. The full list is in `shared/governanceAbi.ts`.

## Design decisions
- **Counts on chain, sprint logic off chain.** The contract only counts. Ranking, dependencies and capacity are done by the logic package, which keeps the contract small and cheap to explain. The result hash lets anyone check that the off-chain decision started from the same counts.
- **Time comes from the block.** The contract uses `block.timestamp`, never the browser clock, so the voting window cannot be faked.
- **Bitmask for duplicates.** While reading a ballot, the contract sets one bit per picked item. A set bit means a repeated pick.
- **Item references, not text.** Putting the uuid hash on chain links a vote to a backlog item without publishing the item itself.
- **Wallet addresses are visible.** Ballots are public on the chain. This is a known limit of the prototype, not a hidden feature.

## Typed client
`contracts/src/client.ts` gives `getGovernance(runnerOrProvider, address)`, `itemRef(uuid)`, `parseProposalCreated(receipt)` and `decodeContractError(err)`. It uses the ABI from `shared/governanceAbi.ts`.

## How to run
From the `contracts/` folder:

    npm install
    npm test              # compile and run all tests
    npm run coverage      # tests with Solidity coverage
    npm run node          # local Hardhat chain on http://127.0.0.1:8545, chainId 31337
    npm run deploy:local  # in a second terminal; writes deployments/localhost.json

Account #0 of the Hardhat node is the Project Manager.

## Test results (as run)
- `npm test`: 82 tests passed, 0 failed. Every rule has at least one passing and one failing case. Time is moved with `time.increaseTo` and `time.setNextBlockTimestamp`, including the exact start and end seconds. One test compares the compiled ABI with `shared/governanceAbi.ts` and fails on any difference.
- `npm run coverage`: 100% statements, 100% branches, 100% functions, 100% lines for `BacklogGovernance.sol`.

## Known limits
- One PM per contract, fixed at deployment. There is no way to change the PM.
- Votes are public and tied to wallet addresses (no secret ballot).
- No fixed-point or weighted voting, no delegation, no tokens (out of scope).
- Tested on the local Hardhat network only. It has not been audited or deployed to a public network.
- The voter list cannot be changed after the proposal is created.
