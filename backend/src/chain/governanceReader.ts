// Read-only access to the BacklogGovernance smart contract.
// The back end never holds a private key and never sends a transaction: it only reads.
// Everything the rest of the code needs is in the GovernanceReader interface, so tests can use a fake.
import { Contract, FetchRequest, Interface, JsonRpcProvider, Network } from 'ethers';
import { GOVERNANCE_ABI } from './governanceAbi';
import { chainId, contractAddress, rpcUrl } from '../config';

// A proposal as stored on the blockchain.
export interface ChainProposal {
  state: number; // 0 DRAFT, 1 OPEN, 2 CLOSED, 3 FINALISED, 4 FAILED
  itemCount: number;
  maxSelections: number;
  startTime: number; // unix seconds
  endTime: number;
  quorum: number;
  ballots: number; // how many votes have been cast
  voterCount: number;
  resultHash: string;
  itemRefs: string[];
  voters: string[];
  counts: number[]; // votes per item
}

// The final result of a proposal on the blockchain.
export interface ChainResult {
  counts: number[];
  ballots: number;
  resultHash: string;
}

export interface GovernanceReader {
  // Address of the contract this reader talks to (null when none is configured).
  contractAddress(): string | null;

  // Looks at a createProposal transaction. Returns null if the transaction is unknown or not mined yet.
  // Otherwise returns the new proposal id, or null for onchainId when the receipt has no ProposalCreated event.
  findCreatedProposal(txHash: string): Promise<{ onchainId: number | null } | null>;

  readProposal(onchainId: number): Promise<ChainProposal>;
  hasVoted(onchainId: number, voter: string): Promise<boolean>;
  readResult(onchainId: number): Promise<ChainResult>;

  // Hash of the transaction that finalised the proposal, if it can be found.
  findFinaliseTx(onchainId: number): Promise<string | null>;
}

// Thrown when no contract address is set (the contract was not deployed yet).
export class ChainNotConfiguredError extends Error {}

// Used to read the events (logs) of the contract.
const contractInterface = new Interface(GOVERNANCE_ABI);

// The reader used by the real server. It connects only when it is first needed,
// so the API can start before the blockchain is up.
export function createChainReader(): GovernanceReader {
  let provider: JsonRpcProvider | null = null;

  // Returns a contract object connected to the blockchain.
  function getContract(): Contract {
    const address = contractAddress();
    if (!address) {
      throw new ChainNotConfiguredError('The governance contract address is not configured.');
    }

    if (!provider) {
      const request = new FetchRequest(rpcUrl());
      request.timeout = 10_000; // give up after 10 seconds

      // A fixed network stops ethers from retrying forever when the node is down: calls just fail.
      // cacheTimeout -1 turns off the 250 ms response cache of ethers, so a sync right after a
      // transaction never reads old data.
      provider = new JsonRpcProvider(request, chainId(), {
        staticNetwork: Network.from(chainId()),
        cacheTimeout: -1,
      });
    }

    return new Contract(address, GOVERNANCE_ABI, provider);
  }

  return {
    contractAddress(): string | null {
      return contractAddress();
    },

    async findCreatedProposal(txHash: string) {
      const contract = getContract();
      const receipt = await contract.runner!.provider!.getTransactionReceipt(txHash);

      // Unknown transaction, or not mined yet.
      if (!receipt) {
        return null;
      }

      // The transaction failed.
      if (receipt.status !== 1) {
        return { onchainId: null };
      }

      // Look for the "ProposalCreated" event of our contract in the receipt.
      const contractAddressLowerCase = (await contract.getAddress()).toLowerCase();
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== contractAddressLowerCase) {
          continue; // an event of some other contract
        }
        const parsedLog = contractInterface.parseLog(log);
        if (parsedLog && parsedLog.name === 'ProposalCreated') {
          return { onchainId: Number(parsedLog.args.id) };
        }
      }
      return { onchainId: null };
    },

    async readProposal(onchainId: number): Promise<ChainProposal> {
      const contract = getContract();
      const proposal = await contract.getProposal(onchainId);

      const itemRefs = await contract.getItemRefs(onchainId);
      const voters = await contract.getVoters(onchainId);
      const counts = await contract.getCounts(onchainId);

      // The contract returns BigInt numbers; the rest of the code uses normal numbers and text.
      return {
        state: Number(proposal.state),
        itemCount: Number(proposal.itemCount),
        maxSelections: Number(proposal.maxSelections),
        startTime: Number(proposal.startTime),
        endTime: Number(proposal.endTime),
        quorum: Number(proposal.quorum),
        ballots: Number(proposal.ballots),
        voterCount: Number(proposal.voterCount),
        resultHash: String(proposal.resultHash),
        itemRefs: Array.from(itemRefs as ArrayLike<unknown>, String),
        voters: Array.from(voters as ArrayLike<unknown>, String),
        counts: Array.from(counts as ArrayLike<unknown>, Number),
      };
    },

    async hasVoted(onchainId: number, voter: string): Promise<boolean> {
      const answer = await getContract().hasVoted(onchainId, voter);
      return Boolean(answer);
    },

    async readResult(onchainId: number): Promise<ChainResult> {
      const result = await getContract().getResult(onchainId);
      return {
        counts: Array.from(result.counts as ArrayLike<unknown>, Number),
        ballots: Number(result.ballots),
        resultHash: String(result.resultHash),
      };
    },

    async findFinaliseTx(onchainId: number): Promise<string | null> {
      const contract = getContract();
      const events = await contract.queryFilter(contract.filters.ProposalFinalised(onchainId), 0, 'latest');
      if (events.length === 0) {
        return null;
      }
      // Use the last one if there are several.
      return events[events.length - 1].transactionHash;
    },
  };
}
