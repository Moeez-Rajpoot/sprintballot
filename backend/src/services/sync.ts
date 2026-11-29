// Reads a proposal from the blockchain and copies what it finds into the database.
// Safe to call as often as you like: it only ever moves the database towards the chain.
import { getAddress } from 'ethers';
import { z } from 'zod';
import { withTransaction } from '../db';
import { badRequest, conflict, HttpError, notFound } from '../errors';
import { ChainNotConfiguredError, ChainProposal, GovernanceReader } from '../chain/governanceReader';
import { computeResultHash } from '../chain/resultHash';
import { selectSprint, votesFromContractCounts } from '../lib/logic';
import { parse } from '../lib/validate';
import * as proposals from '../repos/proposals';
import { isUniqueViolation, requireMember } from './access';

// The request may contain the hash of the transaction that created the proposal on the chain.
const syncSchema = z.object({
  txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'must be a transaction hash').optional(),
});

// The contract stores the state as a number: 0 = DRAFT, 1 = OPEN, 2 = CLOSED ...
const STATUS_OF_CHAIN_STATE: proposals.ProposalStatus[] = ['DRAFT', 'OPEN', 'CLOSED', 'FINALISED', 'FAILED'];

function chainUnavailable(message = 'The blockchain could not be reached. Please try again in a moment.') {
  return new HttpError(502, 'CHAIN_UNAVAILABLE', message);
}

export async function syncProposal(userId: string, proposalId: string, body: unknown, reader: GovernanceReader) {
  const { txHash } = parse(syncSchema, body ?? {});

  const proposal = await proposals.getProposal(proposalId);
  if (!proposal) {
    throw notFound();
  }
  await requireMember(userId, proposal.projectId);

  try {
    // Which contract do we talk to?
    const configuredAddress = reader.contractAddress();
    if (!configuredAddress) {
      throw new ChainNotConfiguredError('The governance contract address is not configured.');
    }
    const contractAddress = getAddress(configuredAddress);

    // A proposal that belongs to a different (older) contract is history. The current chain knows nothing about it.
    if (proposal.contractAddress && proposal.contractAddress.toLowerCase() !== contractAddress.toLowerCase()) {
      return proposal;
    }

    let onchainId = proposal.onchainId;
    let createTxHash: string | undefined = undefined;

    // Link the proposal to the transaction that created it on the chain.
    if (txHash && onchainId === null) {
      const created = await reader.findCreatedProposal(txHash);
      if (!created) {
        throw badRequest('TX_NOT_FOUND', 'That transaction was not found on the chain (it may still be pending).');
      }
      if (created.onchainId === null) {
        throw badRequest('NOT_A_CREATE_TRANSACTION', 'That transaction did not create a proposal on the governance contract.');
      }

      // The chain id must not already belong to another proposal of ours.
      const ownerId = await proposals.findByOnchainId(contractAddress, created.onchainId);
      if (ownerId && ownerId !== proposal.id) {
        throw conflict('ONCHAIN_ID_TAKEN', 'That on-chain proposal belongs to a different proposal.');
      }

      onchainId = created.onchainId;
      createTxHash = txHash;
    }

    // Not created on the chain yet, so there is nothing to read.
    if (onchainId === null) {
      return proposal;
    }

    // Read the chain and confirm it matches this proposal.
    const chainProposal = await reader.readProposal(onchainId);
    assertChainMatchesDatabase(proposal, chainProposal);

    const votedWallets = await findWalletsThatVoted(proposal, onchainId, reader);

    const status = STATUS_OF_CHAIN_STATE[chainProposal.state];
    if (!status) {
      throw chainUnavailable('The chain returned a state this version does not know.');
    }

    // Work out the sprint decision from the final vote counts (only once).
    let decision: proposals.NewDecision | null = null;
    if (status === 'FINALISED' && !proposal.decision) {
      decision = await buildDecision(proposal, onchainId, chainProposal.itemRefs, reader);
    }

    // Save everything in one transaction.
    await withTransaction(async (db) => {
      await proposals.applyChainUpdate(
        proposal.id,
        {
          status: status,
          ballots: chainProposal.ballots,
          counts: chainProposal.counts,
          votedWallets: votedWallets,
          onchainId: onchainId,
          contractAddress: contractAddress,
          createTxHash: createTxHash,
        },
        db,
      );
      if (decision) {
        await proposals.insertDecision(decision, db);
      }
    });
  } catch (err) {
    // Errors we threw on purpose go to the user as they are.
    if (err instanceof HttpError) {
      throw err;
    }

    // Two requests linked the same on-chain proposal at the same moment.
    if (isUniqueViolation(err)) {
      throw conflict('ONCHAIN_ID_TAKEN', 'That on-chain proposal belongs to a different proposal.');
    }

    if (err instanceof ChainNotConfiguredError) {
      throw chainUnavailable(err.message);
    }

    // Anything else: the chain could not be reached. Log the message only.
    let message = 'unknown error';
    if (err instanceof Error) {
      message = err.message;
    }
    console.error('Chain sync failed:', message);
    throw chainUnavailable();
  }

  return proposals.getProposal(proposal.id);
}

// Asks the chain, for every voter of the proposal, whether that wallet has voted.
// Returns the wallets that have.
async function findWalletsThatVoted(
  proposal: proposals.ProposalJson,
  onchainId: number,
  reader: GovernanceReader,
): Promise<string[]> {
  const answers = await Promise.all(
    proposal.voters.map((voter) => reader.hasVoted(onchainId, voter.walletAddress)),
  );

  const wallets: string[] = [];
  for (let i = 0; i < proposal.voters.length; i++) {
    if (answers[i]) {
      wallets.push(proposal.voters[i].walletAddress);
    }
  }
  return wallets;
}

// The copy on the chain must match what the database sent out.
// If it does not, something else was created on the chain, and we refuse to mix them up.
function assertChainMatchesDatabase(proposal: proposals.ProposalJson, chain: ChainProposal) {
  // Same items in the same order?
  const databaseItemRefs = proposal.candidates.map((candidate) => candidate.itemRef.toLowerCase());
  const chainItemRefs = chain.itemRefs.map((ref) => ref.toLowerCase());
  const sameItems = sameList(databaseItemRefs, chainItemRefs);

  // Same voters (the order does not matter, so both lists are sorted first)?
  const databaseVoters = proposal.voters.map((voter) => voter.walletAddress.toLowerCase()).sort();
  const chainVoters = chain.voters.map((address) => address.toLowerCase()).sort();
  const sameVoters = sameList(databaseVoters, chainVoters);

  // Same rules and times?
  const startSeconds = Math.floor(Date.parse(proposal.startTime) / 1000);
  const endSeconds = Math.floor(Date.parse(proposal.endTime) / 1000);
  const sameRules =
    chain.maxSelections === proposal.maxSelections &&
    chain.quorum === proposal.quorum &&
    chain.startTime === startSeconds &&
    chain.endTime === endSeconds;

  if (!sameItems || !sameVoters || !sameRules) {
    throw conflict(
      'CHAIN_MISMATCH',
      'The proposal on the chain does not match this proposal (items, voters, times or rules differ).',
    );
  }
}

// True when both lists have the same entries in the same order.
function sameList(first: string[], second: string[]): boolean {
  if (first.length !== second.length) {
    return false;
  }
  for (let i = 0; i < first.length; i++) {
    if (first[i] !== second[i]) {
      return false;
    }
  }
  return true;
}

// Works out the sprint decision from the final vote counts on the chain.
async function buildDecision(
  proposal: proposals.ProposalJson,
  onchainId: number,
  itemRefs: string[],
  reader: GovernanceReader,
): Promise<proposals.NewDecision> {
  const result = await reader.readResult(onchainId);

  // The contract stored a hash of the result when it was finalised. The numbers we read
  // must give the same hash, otherwise somebody gave us wrong numbers.
  const hashOfNumbers = computeResultHash(onchainId, itemRefs, result.counts, result.ballots);
  if (hashOfNumbers.toLowerCase() !== result.resultHash.toLowerCase()) {
    throw new HttpError(502, 'CHAIN_RESULT_MISMATCH', 'The result read from the chain does not match its stored hash.');
  }

  // The transaction that finalised the proposal. If it cannot be found, we go on without it.
  let finalTxHash: string | null = null;
  try {
    finalTxHash = await reader.findFinaliseTx(onchainId);
  } catch {
    finalTxHash = null;
  }

  // Build the sprint with the logic package: rank the items by votes, then fill the sprint.
  const items = proposal.candidates.map((candidate) => ({
    id: candidate.itemId,
    title: candidate.title,
    storyPoints: candidate.storyPoints,
    dependsOn: candidate.dependsOn,
  }));
  const itemIds = items.map((item) => item.id);
  const votes = votesFromContractCounts(itemIds, result.counts);
  const plan = selectSprint({ items: items, votes: votes, capacity: proposal.capacity });

  return {
    proposalId: proposal.id,
    onchainId: onchainId,
    finalTxHash: finalTxHash,
    resultHash: result.resultHash,
    counts: votes,
    ranking: plan.ranking,
    selected: plan.selected,
    skipped: plan.skipped,
    totalPoints: plan.totalPoints,
    capacity: plan.capacity,
  };
}
