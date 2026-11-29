// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title BacklogGovernance
/// @notice Stores Agile backlog proposals and enforces the voting rules.
/// One ballot per team member. A ballot picks 1..maxSelections items, and each
/// picked item gets one vote (capped approval voting).
/// Only governance data is stored: item references (hashes), voter addresses and counts.
/// The contract holds no ether, has no tokens and cannot be upgraded.
contract BacklogGovernance {
    enum State { DRAFT, OPEN, CLOSED, FINALISED, FAILED }

    struct Proposal {
        State state;
        uint8 itemCount;
        uint8 maxSelections;
        uint64 startTime;
        uint64 endTime;
        uint32 quorum;      // minimum number of ballots, 0 means no quorum
        uint32 ballots;     // ballots cast so far
        bytes32 resultHash; // set when finalised
        bytes32[] itemRefs; // keccak256 of the backlog item uuid
        address[] voters;
        uint32[] counts;    // votes per item, same order as itemRefs
        mapping(address => bool) eligible;
        mapping(address => bool) voted;
        mapping(address => uint8[]) ballot;
    }

    address public immutable projectManager;
    uint256 public proposalCount;
    mapping(uint256 => Proposal) private proposals;

    event ProposalCreated(uint256 indexed id, uint8 itemCount, uint8 maxSelections, uint64 startTime, uint64 endTime, uint32 quorum, uint32 voterCount);
    event ProposalOpened(uint256 indexed id);
    event VoteCast(uint256 indexed id, address indexed voter, uint8[] selections);
    event ProposalClosed(uint256 indexed id);
    event ProposalFinalised(uint256 indexed id, uint32[] counts, uint32 ballots, bytes32 resultHash);
    event ProposalFailed(uint256 indexed id, uint32 ballots, uint32 quorum);

    error NotProjectManager();
    error ProposalNotFound();
    error InvalidState();
    error InvalidParameters();
    error NotEligible();
    error AlreadyVoted();
    error OutsideVotingWindow();
    error TooManySelections();
    error InvalidSelection();
    error DuplicateSelection();
    error VotingStillOpen();
    error QuorumNotMet();
    error QuorumMet();

    modifier onlyProjectManager() {
        if (msg.sender != projectManager) revert NotProjectManager();
        _;
    }

    constructor(address _projectManager) {
        projectManager = _projectManager;
    }

    // ---------------------------------------------------------------
    // Project Manager actions
    // ---------------------------------------------------------------

    /// @notice Create a proposal in state DRAFT. Ids start at 1.
    function createProposal(
        bytes32[] calldata itemRefs,
        address[] calldata voters,
        uint8 maxSelections,
        uint64 startTime,
        uint64 endTime,
        uint32 quorum
    ) external onlyProjectManager returns (uint256 id) {
        if (itemRefs.length < 2 || itemRefs.length > 32) revert InvalidParameters();
        if (voters.length < 1 || voters.length > 200) revert InvalidParameters();
        if (maxSelections < 1 || maxSelections > itemRefs.length) revert InvalidParameters();
        if (endTime <= startTime || endTime <= block.timestamp) revert InvalidParameters();
        if (quorum > voters.length) revert InvalidParameters();

        id = ++proposalCount;
        Proposal storage p = proposals[id];
        p.itemCount = uint8(itemRefs.length);
        p.maxSelections = maxSelections;
        p.startTime = startTime;
        p.endTime = endTime;
        p.quorum = quorum;
        p.itemRefs = itemRefs;
        p.voters = voters;
        p.counts = new uint32[](itemRefs.length);

        // Voters must be non-zero and unique.
        for (uint256 i = 0; i < voters.length; i++) {
            address v = voters[i];
            if (v == address(0) || p.eligible[v]) revert InvalidParameters();
            p.eligible[v] = true;
        }

        emit ProposalCreated(id, p.itemCount, maxSelections, startTime, endTime, quorum, uint32(voters.length));
    }

    /// @notice DRAFT -> OPEN.
    function openProposal(uint256 id) external onlyProjectManager {
        Proposal storage p = _proposal(id);
        if (p.state != State.DRAFT) revert InvalidState();
        p.state = State.OPEN;
        emit ProposalOpened(id);
    }

    /// @notice OPEN -> CLOSED, only after the end time.
    function closeProposal(uint256 id) external onlyProjectManager {
        Proposal storage p = _proposal(id);
        if (p.state != State.OPEN) revert InvalidState();
        if (block.timestamp < p.endTime) revert VotingStillOpen();
        p.state = State.CLOSED;
        emit ProposalClosed(id);
    }

    /// @notice CLOSED -> FINALISED when enough ballots were cast. Stores the result hash.
    function finalise(uint256 id) external onlyProjectManager {
        Proposal storage p = _proposal(id);
        if (p.state != State.CLOSED) revert InvalidState();
        if (p.ballots < p.quorum) revert QuorumNotMet();
        p.state = State.FINALISED;
        p.resultHash = keccak256(abi.encode(id, p.itemRefs, p.counts, p.ballots));
        emit ProposalFinalised(id, p.counts, p.ballots, p.resultHash);
    }

    /// @notice CLOSED -> FAILED when too few ballots were cast.
    function markFailed(uint256 id) external onlyProjectManager {
        Proposal storage p = _proposal(id);
        if (p.state != State.CLOSED) revert InvalidState();
        if (p.ballots >= p.quorum) revert QuorumMet();
        p.state = State.FAILED;
        emit ProposalFailed(id, p.ballots, p.quorum);
    }

    // ---------------------------------------------------------------
    // Voting
    // ---------------------------------------------------------------

    /// @notice Cast one ballot. `selections` are candidate positions (0-based).
    function vote(uint256 id, uint8[] calldata selections) external {
        Proposal storage p = _proposal(id);
        if (p.state != State.OPEN) revert InvalidState();
        if (block.timestamp < p.startTime || block.timestamp >= p.endTime) revert OutsideVotingWindow();
        if (!p.eligible[msg.sender]) revert NotEligible();
        if (p.voted[msg.sender]) revert AlreadyVoted();
        if (selections.length == 0) revert InvalidSelection();
        if (selections.length > p.maxSelections) revert TooManySelections();

        uint256 seen = 0; // bit i is set when item i was already picked
        for (uint256 i = 0; i < selections.length; i++) {
            uint8 s = selections[i];
            if (s >= p.itemCount) revert InvalidSelection();
            uint256 bit = uint256(1) << s;
            if (seen & bit != 0) revert DuplicateSelection();
            seen |= bit;
            p.counts[s] += 1;
        }

        p.voted[msg.sender] = true;
        p.ballot[msg.sender] = selections;
        p.ballots += 1;
        emit VoteCast(id, msg.sender, selections);
    }

    // ---------------------------------------------------------------
    // Read functions
    // ---------------------------------------------------------------

    function getProposal(uint256 id) external view returns (
        uint8 state, uint8 itemCount, uint8 maxSelections, uint64 startTime, uint64 endTime,
        uint32 quorum, uint32 ballots, uint32 voterCount, bytes32 resultHash
    ) {
        Proposal storage p = _proposal(id);
        return (uint8(p.state), p.itemCount, p.maxSelections, p.startTime, p.endTime,
            p.quorum, p.ballots, uint32(p.voters.length), p.resultHash);
    }

    function getItemRefs(uint256 id) external view returns (bytes32[] memory) {
        return _proposal(id).itemRefs;
    }

    function getVoters(uint256 id) external view returns (address[] memory) {
        return _proposal(id).voters;
    }

    /// @notice Votes per item. Works in any state (the chain is public anyway).
    function getCounts(uint256 id) external view returns (uint32[] memory) {
        return _proposal(id).counts;
    }

    /// @notice The official result. Only available once FINALISED.
    function getResult(uint256 id) external view returns (uint32[] memory counts, uint32 ballots, bytes32 resultHash) {
        Proposal storage p = _proposal(id);
        if (p.state != State.FINALISED) revert InvalidState();
        return (p.counts, p.ballots, p.resultHash);
    }

    function getBallot(uint256 id, address voter) external view returns (uint8[] memory) {
        return _proposal(id).ballot[voter];
    }

    function hasVoted(uint256 id, address voter) external view returns (bool) {
        return _proposal(id).voted[voter];
    }

    function isEligible(uint256 id, address voter) external view returns (bool) {
        return _proposal(id).eligible[voter];
    }

    // Look up a proposal or revert if the id was never created.
    function _proposal(uint256 id) private view returns (Proposal storage) {
        if (id == 0 || id > proposalCount) revert ProposalNotFound();
        return proposals[id];
    }
}
