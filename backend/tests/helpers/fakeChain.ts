// An in-memory stand-in for the BacklogGovernance contract, used by most tests.
// It follows the contract's state machine closely enough to test the sync logic.
import { randomBytes } from 'node:crypto';
import type { ChainProposal, ChainResult, GovernanceReader } from '../../src/chain/governanceReader';
import { computeResultHash } from '../../src/chain/resultHash';

interface FakeProposal {
  state: number;
  itemRefs: string[];
  voters: string[];
  maxSelections: number;
  quorum: number;
  startTime: number;
  endTime: number;
  ballots: Map<string, number[]>;
  resultHash: string;
  finaliseTx: string | null;
}

export class FakeChain implements GovernanceReader {
  proposals = new Map<number, FakeProposal>();
  txs = new Map<string, number | null>(); // tx hash -> proposal id (null = a transaction that is not a create)
  address = '0x5FbDB2315678afecb367f032d93F642f64180aa3'; // the fake contract's address; change it to simulate a new deployment
  down = false; // pretend the node is unreachable
  corruptResultHash = false; // pretend the stored hash is wrong
  private nextId = 1;

  // Simulates a restarted chain or a new deployment: empty state, ids start at 1 again.
  redeploy(address: string) {
    this.address = address;
    this.proposals.clear();
    this.txs.clear();
    this.nextId = 1;
    this.down = false;
    this.corruptResultHash = false;
  }

  private check() {
    if (this.down) throw new Error('connect ECONNREFUSED 127.0.0.1:8545');
  }
  private get(id: number) {
    const p = this.proposals.get(id);
    if (!p) throw new Error('ProposalNotFound');
    return p;
  }
  private hash = () => '0x' + randomBytes(32).toString('hex');

  // ---- What the Project Manager and members would do with their wallets ----
  create(p: { itemRefs: string[]; voters: string[]; maxSelections: number; quorum: number; startTime: number; endTime: number }) {
    const id = this.nextId++;
    this.proposals.set(id, { ...p, state: 0, ballots: new Map(), resultHash: '0x' + '00'.repeat(32), finaliseTx: null });
    const txHash = this.hash();
    this.txs.set(txHash, id);
    return { id, txHash };
  }
  // Creates from the JSON the API returned for a proposal.
  createFrom(api: any, overrides: Partial<{ voters: string[]; quorum: number; endTime: number }> = {}) {
    return this.create({
      itemRefs: api.candidates.map((c: any) => c.itemRef),
      voters: overrides.voters ?? api.voters.map((v: any) => v.walletAddress),
      maxSelections: api.maxSelections,
      quorum: overrides.quorum ?? api.quorum,
      startTime: Math.floor(Date.parse(api.startTime) / 1000),
      endTime: overrides.endTime ?? Math.floor(Date.parse(api.endTime) / 1000),
    });
  }
  open(id: number) {
    this.get(id).state = 1;
  }
  vote(id: number, voter: string, selections: number[]) {
    const p = this.get(id);
    if (p.state !== 1) throw new Error('InvalidState');
    if (!p.voters.some((v) => v.toLowerCase() === voter.toLowerCase())) throw new Error('NotEligible');
    p.ballots.set(voter.toLowerCase(), selections);
  }
  close(id: number) {
    this.get(id).state = 2;
  }
  finalise(id: number) {
    const p = this.get(id);
    p.state = 3;
    const r = this.counts(id);
    p.resultHash = computeResultHash(id, p.itemRefs, r, p.ballots.size);
    p.finaliseTx = this.hash();
  }
  markFailed(id: number) {
    this.get(id).state = 4;
  }
  addUnrelatedTx() {
    const txHash = this.hash();
    this.txs.set(txHash, null);
    return txHash;
  }
  private counts(id: number): number[] {
    const p = this.get(id);
    const counts = p.itemRefs.map(() => 0);
    for (const sel of p.ballots.values()) for (const i of sel) counts[i]++;
    return counts;
  }

  // ---- GovernanceReader (what the back end uses) ----
  contractAddress() {
    return this.address;
  }
  async findCreatedProposal(txHash: string) {
    this.check();
    if (!this.txs.has(txHash)) return null;
    return { onchainId: this.txs.get(txHash) ?? null };
  }
  async readProposal(id: number): Promise<ChainProposal> {
    this.check();
    const p = this.get(id);
    return {
      state: p.state,
      itemCount: p.itemRefs.length,
      maxSelections: p.maxSelections,
      startTime: p.startTime,
      endTime: p.endTime,
      quorum: p.quorum,
      ballots: p.ballots.size,
      voterCount: p.voters.length,
      resultHash: p.resultHash,
      itemRefs: p.itemRefs,
      voters: p.voters,
      counts: this.counts(id),
    };
  }
  async hasVoted(id: number, voter: string) {
    this.check();
    return this.get(id).ballots.has(voter.toLowerCase());
  }
  async readResult(id: number): Promise<ChainResult> {
    this.check();
    const p = this.get(id);
    const hash = this.corruptResultHash ? '0x' + 'ab'.repeat(32) : p.resultHash;
    return { counts: this.counts(id), ballots: p.ballots.size, resultHash: hash };
  }
  async findFinaliseTx(id: number) {
    this.check();
    return this.get(id).finaliseTx;
  }
}
