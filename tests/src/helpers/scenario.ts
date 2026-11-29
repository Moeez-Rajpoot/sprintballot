// A ready-made proposal on a fresh contract, used by the contract requirement tests.
import { Contract, id as keccakId, type JsonRpcProvider, type Wallet } from 'ethers';
import { accounts, deployGovernance, latestTime, newProvider } from './chain.ts';

export interface Scenario {
  provider: JsonRpcProvider;
  gov: Contract;            // connected to the Project Manager
  pm: Wallet;
  voters: Wallet[];         // eligible voters (Hardhat accounts #1..#n)
  outsider: Wallet;         // an account that is NOT in the voter list
  accounts: Wallet[];
  id: bigint;               // proposal id (1 for the first proposal)
  itemRefs: string[];
  itemUuids: string[];
  start: number;
  end: number;
  maxSelections: number;
  quorum: number;
}

export interface ScenarioOptions {
  itemCount?: number;
  voterCount?: number;      // eligible voters, accounts #1..#voterCount (max 8)
  maxSelections?: number;
  quorum?: number;
  startOffset?: number;     // seconds after the latest block
  duration?: number;        // seconds between start and end
  open?: boolean;           // call openProposal
}

export const GAS = { gasLimit: 3_000_000 };

// Fresh contract + one proposal in state DRAFT (or OPEN when options.open is true).
export async function setupScenario(options: ScenarioOptions = {}): Promise<Scenario> {
  const provider = newProvider();
  const accs = accounts(provider);
  const pm = accs[0];
  const gov = (await deployGovernance(pm)).connect(pm) as Contract;

  const itemCount = options.itemCount ?? 4;
  const voterCount = options.voterCount ?? 5;
  const maxSelections = options.maxSelections ?? 2;
  const quorum = options.quorum ?? 3;
  const now = await latestTime(provider);
  const start = now + (options.startOffset ?? 100);
  const end = start + (options.duration ?? 3600);

  const itemUuids = Array.from({ length: itemCount }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const itemRefs = itemUuids.map((u) => keccakId(u));
  const voters = accs.slice(1, 1 + voterCount);

  const tx = await gov.createProposal(itemRefs, voters.map((v) => v.address), maxSelections, start, end, quorum, GAS);
  await tx.wait();
  if (options.open) await (await gov.openProposal(1, GAS)).wait();

  return { provider, gov, pm, voters, outsider: accs[9], accounts: accs, id: 1n, itemRefs, itemUuids, start, end, maxSelections, quorum };
}

// Cast a ballot as the given voter.
export async function castVote(s: Scenario, voter: Wallet, selections: number[]) {
  const tx = await (s.gov.connect(voter) as Contract).vote(s.id, selections, GAS);
  return tx.wait();
}
