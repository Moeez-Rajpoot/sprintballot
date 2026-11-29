// Small typed wrapper around the BacklogGovernance contract (ethers v6).
// The ABI comes from shared/governanceAbi.ts, so this file works without compiling the contract.
import { Contract, ContractRunner, ContractTransactionResponse, Interface, TransactionReceipt, id } from "ethers";
import { GOVERNANCE_ABI } from "../../shared/governanceAbi";

export { GOVERNANCE_ABI, ChainState } from "../../shared/governanceAbi";

type Tx = Promise<ContractTransactionResponse>;

export type ProposalInfo = {
  state: bigint; itemCount: bigint; maxSelections: bigint; startTime: bigint; endTime: bigint;
  quorum: bigint; ballots: bigint; voterCount: bigint; resultHash: string;
};

export type GovernanceContract = Contract & {
  projectManager(): Promise<string>;
  proposalCount(): Promise<bigint>;
  createProposal(itemRefs: string[], voters: string[], maxSelections: number, startTime: number | bigint, endTime: number | bigint, quorum: number): Tx;
  openProposal(id: bigint | number): Tx;
  vote(id: bigint | number, selections: number[]): Tx;
  closeProposal(id: bigint | number): Tx;
  finalise(id: bigint | number): Tx;
  markFailed(id: bigint | number): Tx;
  getProposal(id: bigint | number): Promise<ProposalInfo>;
  getItemRefs(id: bigint | number): Promise<string[]>;
  getVoters(id: bigint | number): Promise<string[]>;
  getCounts(id: bigint | number): Promise<bigint[]>;
  getResult(id: bigint | number): Promise<{ counts: bigint[]; ballots: bigint; resultHash: string }>;
  getBallot(id: bigint | number, voter: string): Promise<bigint[]>;
  hasVoted(id: bigint | number, voter: string): Promise<boolean>;
  isEligible(id: bigint | number, voter: string): Promise<boolean>;
};

const iface = new Interface([...GOVERNANCE_ABI]);

/** Connect to the deployed contract. Pass a signer to send transactions, or a provider to only read. */
export function getGovernance(runnerOrProvider: ContractRunner, address: string): GovernanceContract {
  return new Contract(address, iface, runnerOrProvider) as GovernanceContract;
}

/** The on-chain reference of a backlog item: keccak256 of the uuid text. */
export function itemRef(uuid: string): string {
  return id(uuid);
}

/** Read the ProposalCreated event from a createProposal receipt. Returns the new proposal id. */
export function parseProposalCreated(receipt: TransactionReceipt): { id: bigint; itemCount: number; maxSelections: number; startTime: bigint; endTime: bigint; quorum: number; voterCount: number } {
  for (const log of receipt.logs) {
    let parsed;
    try {
      parsed = iface.parseLog({ topics: [...log.topics], data: log.data });
    } catch {
      continue; // log from another contract
    }
    if (parsed && parsed.name === "ProposalCreated") {
      const a = parsed.args;
      return {
        id: a.id, itemCount: Number(a.itemCount), maxSelections: Number(a.maxSelections),
        startTime: a.startTime, endTime: a.endTime, quorum: Number(a.quorum), voterCount: Number(a.voterCount),
      };
    }
  }
  throw new Error("ProposalCreated event not found in receipt");
}

/** Turn a revert from the contract into its custom error name, e.g. "AlreadyVoted". Returns null if unknown. */
export function decodeContractError(err: unknown): string | null {
  const data = (err as { data?: string; error?: { data?: string } })?.data ?? (err as { error?: { data?: string } })?.error?.data;
  if (typeof data !== "string") return null;
  return iface.parseError(data)?.name ?? null;
}
