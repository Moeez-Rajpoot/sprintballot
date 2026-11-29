// Requirement tests built on the shared fixtures, plus checks on the compiled contract itself.
import { describe, it, expect } from 'vitest';
import { Interface, id as keccakId, type Contract } from 'ethers';
import { GOVERNANCE_ABI } from '../../../shared/governanceAbi.ts';
import { expectRevert, latestTime, loadArtifact, mineAt } from '../helpers/chain.ts';
import { GAS, castVote, setupScenario } from '../helpers/scenario.ts';
import { loadFixture } from '../helpers/paths.ts';

describe('Contract: quorum fixture (quorum_not_reached.json)', () => {
  const fx = loadFixture('quorum_not_reached');

  async function run(ballots: number[][]) {
    const s = await setupScenario({
      open: true, itemCount: fx.items.length, voterCount: fx.voterCount, maxSelections: fx.maxSelections, quorum: fx.quorum,
    });
    await mineAt(s.provider, s.start);
    for (let i = 0; i < ballots.length; i++) await castVote(s, s.voters[i], ballots[i]);
    await mineAt(s.provider, s.end);
    await (await s.gov.closeProposal(1, GAS)).wait();
    return s;
  }

  it('C-80 (F6) 2 ballots out of quorum 3: counts are as calculated by hand, finalise fails, markFailed works', async () => {
    const s = await run(fx.failedCase.ballots);
    expect((await s.gov.getCounts(1)).map(Number)).toEqual(fx.failedCase.expectedCounts);
    expect(Number((await s.gov.getProposal(1)).ballots)).toBe(fx.failedCase.expectedBallots);
    await expectRevert(s.gov.finalise(1, GAS), 'QuorumNotMet');
    await (await s.gov.markFailed(1, GAS)).wait();
    expect(Number((await s.gov.getProposal(1)).state)).toBe(4); // FAILED
  });

  it('C-81 (F6) the third ballot reaches the quorum: finalise works and markFailed is refused', async () => {
    const s = await run(fx.reachedCase.ballots);
    await expectRevert(s.gov.markFailed(1, GAS), 'QuorumMet');
    await (await s.gov.finalise(1, GAS)).wait();
    const result = await s.gov.getResult(1);
    expect(result.counts.map(Number)).toEqual(fx.reachedCase.expectedCounts);
    expect(Number(result.ballots)).toBe(fx.reachedCase.expectedBallots);
  });
});

describe('Contract: one-item proposal', () => {
  it('C-82 a proposal with a single candidate item is refused (the minimum is 2)', async () => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    await expectRevert(
      s.gov.createProposal([keccakId('only-item')], [s.voters[0].address], 1, now + 10, now + 100, 0, GAS), 'InvalidParameters');
  });
});

describe('Contract: what the compiled contract exposes', () => {
  const functions = (abi: any[]) => abi.filter((f) => f.type === 'function');

  it('C-90 the compiled ABI has exactly the functions, events and errors of shared/governanceAbi.ts', () => {
    const compiled = new Interface(loadArtifact().abi);
    const shared = new Interface(GOVERNANCE_ABI as unknown as string[]);
    const sig = (i: Interface) => ({
      functions: i.fragments.filter((f) => f.type === 'function').map((f: any) => f.format('full')).sort(),
      events: i.fragments.filter((f) => f.type === 'event').map((f: any) => f.format('full')).sort(),
      errors: i.fragments.filter((f) => f.type === 'error').map((f: any) => f.format('full')).sort(),
    });
    expect(sig(compiled)).toEqual(sig(shared));
  });

  it('C-91 no function is payable and there is no receive or fallback function (no ether)', () => {
    const abi = loadArtifact().abi;
    expect(abi.filter((f) => f.stateMutability === 'payable')).toEqual([]);
    expect(abi.filter((f) => f.type === 'receive' || f.type === 'fallback')).toEqual([]);
  });

  it('C-92 there is no upgrade, ownership transfer or token function', () => {
    const names = functions(loadArtifact().abi).map((f) => f.name.toLowerCase());
    for (const word of ['upgrade', 'transferownership', 'setowner', 'selfdestruct', 'transfer', 'approve', 'mint', 'balanceof']) {
      expect(names.filter((n) => n.includes(word))).toEqual([]);
    }
  });

  it('C-93 only governance data is stored: no function or event uses text (string) values', () => {
    const abi = loadArtifact().abi.filter((f) => f.type === 'function' || f.type === 'event');
    const hasString = (params: any[]): boolean => (params ?? []).some((p) => p.type.startsWith('string') || hasString(p.components));
    for (const f of abi) {
      expect(hasString(f.inputs), `${f.name} inputs`).toBe(false);
      expect(hasString(f.outputs), `${f.name} outputs`).toBe(false);
    }
  });

  it('C-94 the voter-facing view functions work without a wallet (plain provider)', async () => {
    const s = await setupScenario({ open: true });
    const reader = s.gov.connect(s.provider) as Contract;
    expect(await reader.projectManager()).toBe(s.pm.address);
    expect(await reader.isEligible(1, s.voters[0].address)).toBe(true);
    expect(await reader.hasVoted(1, s.voters[0].address)).toBe(false);
    expect((await reader.getVoters(1)).length).toBe(5);
  });
});
