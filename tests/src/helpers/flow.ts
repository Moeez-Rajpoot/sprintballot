// Steps of the governance flow as the front end performs them (the back end never sends transactions).
import { Contract, type Wallet } from 'ethers';
import { inject } from 'vitest';
import { GOVERNANCE_ABI } from '../../../shared/governanceAbi.ts';
import { accounts, increaseTime, latestTime, newProvider } from './chain.ts';
import type { Api, World } from './api.ts';

export const GAS = { gasLimit: 5_000_000 };

export function chain() {
  const provider = newProvider();
  const wallets = accounts(provider);
  const address = inject('stack').contractAddress;
  const governance = (signer: Wallet) => new Contract(address, GOVERNANCE_ABI as unknown as string[], signer);
  return { provider, wallets, pm: wallets[0], governance };
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

// Create the proposal in the API (state DRAFT_DB). Times are taken from the chain clock, not from Date.now().
export async function createDraftProposal(world: World, options: {
  title?: string; itemKeys?: string[]; maxSelections?: number; quorum?: number; durationSeconds?: number;
} = {}) {
  const { provider } = chain();
  const now = await latestTime(provider);
  const keys = options.itemKeys ?? world.ballots.candidateOrder;
  const body = {
    title: options.title ?? 'Which backlog items should be prioritised for Sprint 1?',
    sprintId: world.sprintId,
    itemIds: keys.map((k: string) => world.items[k]),
    maxSelections: options.maxSelections ?? world.ballots.maxSelections,
    quorum: options.quorum ?? world.ballots.quorum,
    startTime: iso(now - 30),
    endTime: iso(now + (options.durationSeconds ?? 3600)),
  };
  return world.api.post(`/projects/${world.projectId}/proposals`, body, world.pm.token);
}

// The PM signs createProposal with the data the API gave back. Returns the transaction hash.
export async function createOnChain(proposal: any): Promise<string> {
  const { pm, governance } = chain();
  const tx = await governance(pm).createProposal(
    proposal.candidates.map((c: any) => c.itemRef),
    proposal.voters.map((v: any) => v.walletAddress),
    proposal.maxSelections,
    Math.floor(Date.parse(proposal.startTime) / 1000),
    Math.floor(Date.parse(proposal.endTime) / 1000),
    proposal.quorum,
    GAS,
  );
  await tx.wait();
  return tx.hash;
}

export async function pmCalls(method: 'openProposal' | 'closeProposal' | 'finalise' | 'markFailed', onchainId: number | bigint): Promise<string> {
  const { pm, governance } = chain();
  const tx = await governance(pm)[method](onchainId, GAS);
  await tx.wait();
  return tx.hash;
}

export async function memberVotes(member: { wallet: Wallet }, onchainId: number | bigint, positions: number[]): Promise<string> {
  const { provider, governance } = chain();
  const tx = await governance(member.wallet.connect(provider)).vote(onchainId, positions, GAS);
  await tx.wait();
  return tx.hash;
}

// Move the chain clock past the end of voting.
export async function fastForward(seconds = 3700) {
  await increaseTime(chain().provider, seconds);
}

export const sync = (api: Api, token: string, proposalId: string, txHash?: string) =>
  api.post(`/proposals/${proposalId}/sync`, txHash ? { txHash } : {}, token);
