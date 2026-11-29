// In-memory mock of the BacklogGovernance smart contract for NEXT_PUBLIC_MOCK=true.
import { AbiCoder, id as keccakText, keccak256 } from 'ethers';

export type GovernanceMethod = 'createProposal' | 'openProposal' | 'vote' | 'closeProposal' | 'finalise' | 'markFailed';

// The proposal states. The numbers are the same as in the Solidity contract.
export const STATE = { DRAFT: 0, OPEN: 1, CLOSED: 2, FINALISED: 3, FAILED: 4 } as const;

// A proposal as stored on the pretend chain.
export interface ChainProposal {
  id: number;
  state: number;
  itemRefs: string[];
  voters: string[];
  maxSelections: number;
  startTime: number;
  endTime: number;
  quorum: number;
  ballots: number; // how many votes were cast
  counts: number[]; // votes per item
  ballotsByVoter: Record<string, number[]>; // wallet address (lower case) -> the positions that wallet voted for
  resultHash: string;
}

// Everything the pretend chain remembers.
export interface ChainData {
  timeOffset: number; // seconds that "fast-forward" added to the real clock
  manager: string; // the wallet of the Project Manager
  proposals: ChainProposal[];
  txCreated: Record<string, number>; // hash of a create transaction -> proposal id
  txCount: number; // how many transactions have run
}

// An error that looks like a contract revert, so the same error-message code can be used for it.
export class MockRevertError extends Error {
  revert: { name: string };

  constructor(name: string) {
    super(`execution reverted with custom error '${name}()'`);
    this.name = 'MockRevertError';
    this.revert = { name };
  }
}

// A new, empty chain.
export function newChainData(manager: string): ChainData {
  return { timeOffset: 0, manager: manager, proposals: [], txCreated: {}, txCount: 0 };
}

export class MockChain {
  data: ChainData;
  private onChange: () => void; // called after every change, so the data can be saved

  constructor(data: ChainData, onChange: () => void = () => {}) {
    this.data = data;
    this.onChange = onChange;
  }

  // The time of the chain in unix seconds: the real clock plus what was fast-forwarded.
  now(): number {
    return Math.floor(Date.now() / 1000) + this.data.timeOffset;
  }

  // Fast-forwards the chain clock. Returns the new time.
  increaseTime(seconds: number): number {
    this.data.timeOffset += Math.max(0, Math.floor(seconds));
    this.onChange();
    return this.now();
  }

  // The proposal with this id. Fails like the contract when there is none.
  get(id: number): ChainProposal {
    const proposal = this.data.proposals.find((candidate) => candidate.id === id);
    if (!proposal) {
      throw new MockRevertError('ProposalNotFound');
    }
    return proposal;
  }

  // Only the Project Manager's wallet may do this.
  private requireManager(from: string) {
    if (from.toLowerCase() !== this.data.manager.toLowerCase()) {
      throw new MockRevertError('NotProjectManager');
    }
  }

  // The proposal must be in this state.
  private requireState(proposal: ChainProposal, state: number) {
    if (proposal.state !== state) {
      throw new MockRevertError('InvalidState');
    }
  }

  // Runs one transaction. Returns its hash, or throws a revert error.
  execute(from: string, method: GovernanceMethod, args: any[]): { hash: string } {
    const hash = keccakText(`mock-tx-${this.data.txCount + 1}-${method}`);

    if (method === 'createProposal') {
      this.createProposal(from, args, hash);
    } else if (method === 'openProposal') {
      this.open(from, Number(args[0]));
    } else if (method === 'vote') {
      const selections = (args[1] as any[]).map(Number);
      this.vote(from, Number(args[0]), selections);
    } else if (method === 'closeProposal') {
      this.close(from, Number(args[0]));
    } else if (method === 'finalise') {
      this.finalise(from, Number(args[0]));
    } else if (method === 'markFailed') {
      this.markFailed(from, Number(args[0]));
    }

    this.data.txCount += 1;
    this.onChange();
    return { hash: hash };
  }

  private createProposal(from: string, args: any[], hash: string) {
    this.requireManager(from);

    const itemRefs = args[0] as string[];
    const voters = args[1] as string[];
    const maxSelections = Number(args[2]);
    const startTime = Number(args[3]);
    const endTime = Number(args[4]);
    const quorum = Number(args[5]);

    // The voters must be different wallets.
    const votersLowerCase = voters.map((voter) => voter.toLowerCase());
    const hasRepeatedVoter = new Set(votersLowerCase).size !== votersLowerCase.length;

    // The same checks as the contract.
    const isInvalid =
      itemRefs.length < 2 ||
      itemRefs.length > 32 ||
      voters.length < 1 ||
      voters.length > 200 ||
      hasRepeatedVoter ||
      maxSelections < 1 ||
      maxSelections > itemRefs.length ||
      endTime <= startTime ||
      endTime <= this.now() ||
      quorum > voters.length;
    if (isInvalid) {
      throw new MockRevertError('InvalidParameters');
    }

    const id = this.data.proposals.length + 1; // ids start at 1
    this.data.proposals.push({
      id: id,
      state: STATE.DRAFT,
      itemRefs: [...itemRefs],
      voters: [...voters],
      maxSelections: maxSelections,
      startTime: startTime,
      endTime: endTime,
      quorum: quorum,
      ballots: 0,
      counts: itemRefs.map(() => 0),
      ballotsByVoter: {},
      resultHash: '0x' + '0'.repeat(64),
    });
    this.data.txCreated[hash] = id;
  }

  // DRAFT -> OPEN
  private open(from: string, id: number) {
    this.requireManager(from);
    const proposal = this.get(id);
    this.requireState(proposal, STATE.DRAFT);
    proposal.state = STATE.OPEN;
  }

  private vote(from: string, id: number, selections: number[]) {
    const proposal = this.get(id);
    this.requireState(proposal, STATE.OPEN);

    // Only inside the voting time.
    const now = this.now();
    if (now < proposal.startTime || now >= proposal.endTime) {
      throw new MockRevertError('OutsideVotingWindow');
    }

    // Only wallets on the voter list, and only once.
    const voterKey = from.toLowerCase();
    const isOnVoterList = proposal.voters.some((voter) => voter.toLowerCase() === voterKey);
    if (!isOnVoterList) {
      throw new MockRevertError('NotEligible');
    }
    if (proposal.ballotsByVoter[voterKey]) {
      throw new MockRevertError('AlreadyVoted');
    }

    // The selection itself must be valid.
    if (selections.length === 0) {
      throw new MockRevertError('InvalidSelection');
    }
    if (selections.length > proposal.maxSelections) {
      throw new MockRevertError('TooManySelections');
    }
    for (const position of selections) {
      if (position < 0 || position >= proposal.itemRefs.length) {
        throw new MockRevertError('InvalidSelection');
      }
    }
    if (new Set(selections).size !== selections.length) {
      throw new MockRevertError('DuplicateSelection');
    }

    // Count the vote.
    proposal.ballotsByVoter[voterKey] = selections;
    proposal.ballots += 1;
    for (const position of selections) {
      proposal.counts[position] += 1;
    }
  }

  // OPEN -> CLOSED, only after the end time.
  private close(from: string, id: number) {
    this.requireManager(from);
    const proposal = this.get(id);
    this.requireState(proposal, STATE.OPEN);
    if (this.now() < proposal.endTime) {
      throw new MockRevertError('VotingStillOpen');
    }
    proposal.state = STATE.CLOSED;
  }

  // CLOSED -> FINALISED, only when enough people voted (the quorum). Stores the result hash.
  private finalise(from: string, id: number) {
    this.requireManager(from);
    const proposal = this.get(id);
    this.requireState(proposal, STATE.CLOSED);
    if (proposal.ballots < proposal.quorum) {
      throw new MockRevertError('QuorumNotMet');
    }
    proposal.state = STATE.FINALISED;

    const types = ['uint256', 'bytes32[]', 'uint32[]', 'uint32'];
    const values = [proposal.id, proposal.itemRefs, proposal.counts, proposal.ballots];
    proposal.resultHash = keccak256(AbiCoder.defaultAbiCoder().encode(types, values));
  }

  // CLOSED -> FAILED, only when the quorum was NOT reached.
  private markFailed(from: string, id: number) {
    this.requireManager(from);
    const proposal = this.get(id);
    this.requireState(proposal, STATE.CLOSED);
    if (proposal.ballots >= proposal.quorum) {
      throw new MockRevertError('QuorumMet');
    }
    proposal.state = STATE.FAILED;
  }
}
