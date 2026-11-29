// Human-readable ABI of BacklogGovernance (ethers v6 format).
// The Solidity contract in /contracts MUST match this exactly. Back end and front end import this file
// (or a copy of it) so they do not have to wait for the contract to be compiled.
export const GOVERNANCE_ABI = [
  "constructor(address _projectManager)",
  "function projectManager() view returns (address)",
  "function proposalCount() view returns (uint256)",
  "function createProposal(bytes32[] itemRefs, address[] voters, uint8 maxSelections, uint64 startTime, uint64 endTime, uint32 quorum) returns (uint256 id)",
  "function openProposal(uint256 id)",
  "function vote(uint256 id, uint8[] selections)",
  "function closeProposal(uint256 id)",
  "function finalise(uint256 id)",
  "function markFailed(uint256 id)",
  "function getProposal(uint256 id) view returns (uint8 state, uint8 itemCount, uint8 maxSelections, uint64 startTime, uint64 endTime, uint32 quorum, uint32 ballots, uint32 voterCount, bytes32 resultHash)",
  "function getItemRefs(uint256 id) view returns (bytes32[])",
  "function getVoters(uint256 id) view returns (address[])",
  "function getCounts(uint256 id) view returns (uint32[])",
  "function getResult(uint256 id) view returns (uint32[] counts, uint32 ballots, bytes32 resultHash)",
  "function getBallot(uint256 id, address voter) view returns (uint8[])",
  "function hasVoted(uint256 id, address voter) view returns (bool)",
  "function isEligible(uint256 id, address voter) view returns (bool)",
  "event ProposalCreated(uint256 indexed id, uint8 itemCount, uint8 maxSelections, uint64 startTime, uint64 endTime, uint32 quorum, uint32 voterCount)",
  "event ProposalOpened(uint256 indexed id)",
  "event VoteCast(uint256 indexed id, address indexed voter, uint8[] selections)",
  "event ProposalClosed(uint256 indexed id)",
  "event ProposalFinalised(uint256 indexed id, uint32[] counts, uint32 ballots, bytes32 resultHash)",
  "event ProposalFailed(uint256 indexed id, uint32 ballots, uint32 quorum)",
  "error NotProjectManager()",
  "error ProposalNotFound()",
  "error InvalidState()",
  "error InvalidParameters()",
  "error NotEligible()",
  "error AlreadyVoted()",
  "error OutsideVotingWindow()",
  "error TooManySelections()",
  "error InvalidSelection()",
  "error DuplicateSelection()",
  "error VotingStillOpen()",
  "error QuorumNotMet()",
  "error QuorumMet()"
] as const;

// Proposal states, same numbers as the Solidity enum.
export enum ChainState { DRAFT = 0, OPEN = 1, CLOSED = 2, FINALISED = 3, FAILED = 4 }
