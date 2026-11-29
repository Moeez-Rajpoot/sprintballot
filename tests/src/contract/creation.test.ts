// Requirement tests: deploying the contract and creating proposals (spec section 1).
import { describe, it, expect } from 'vitest';
import { Contract, ZeroAddress, id as keccakId } from 'ethers';
import { accounts, deployGovernance, expectRevert, latestTime, newProvider } from '../helpers/chain.ts';
import { GAS, setupScenario } from '../helpers/scenario.ts';

const uuids = (n: number) => Array.from({ length: n }, (_, i) => keccakId(`item-${i}`));

describe('Contract: deployment and proposal creation', () => {
  it('C-01 the constructor sets the Project Manager and the contract holds no ether', async () => {
    const provider = newProvider();
    const [pm, other] = accounts(provider);
    const gov = await deployGovernance(pm);
    expect(await gov.projectManager()).toBe(pm.address);
    expect(await gov.proposalCount()).toBe(0n);
    expect(await provider.getBalance(await gov.getAddress())).toBe(0n);
    // There is no payable function, so plain ether transfers must be refused.
    await expect(other.sendTransaction({ to: await gov.getAddress(), value: 1n, ...GAS })).rejects.toBeTruthy();
    expect(await provider.getBalance(await gov.getAddress())).toBe(0n);
  });

  it('C-02 createProposal stores everything and returns id 1 in state DRAFT', async () => {
    const s = await setupScenario({ itemCount: 4, voterCount: 5, maxSelections: 2, quorum: 3 });
    const p = await s.gov.getProposal(1);
    expect(Number(p.state)).toBe(0); // DRAFT
    expect(Number(p.itemCount)).toBe(4);
    expect(Number(p.maxSelections)).toBe(2);
    expect(Number(p.startTime)).toBe(s.start);
    expect(Number(p.endTime)).toBe(s.end);
    expect(Number(p.quorum)).toBe(3);
    expect(Number(p.ballots)).toBe(0);
    expect(Number(p.voterCount)).toBe(5);
    expect(await s.gov.getItemRefs(1)).toEqual(s.itemRefs);
    expect(await s.gov.getVoters(1)).toEqual(s.voters.map((v) => v.address));
    expect((await s.gov.getCounts(1)).map(Number)).toEqual([0, 0, 0, 0]);
    expect(await s.gov.proposalCount()).toBe(1n);
  });

  it('C-03 createProposal emits ProposalCreated with the stored values', async () => {
    const s = await setupScenario({ itemCount: 3, voterCount: 2, maxSelections: 1, quorum: 0 });
    const logs = await s.gov.queryFilter(s.gov.filters.ProposalCreated());
    expect(logs).toHaveLength(1);
    const a: any = (logs[0] as any).args;
    expect(a.id).toBe(1n);
    expect([Number(a.itemCount), Number(a.maxSelections), Number(a.quorum), Number(a.voterCount)]).toEqual([3, 1, 0, 2]);
    expect([Number(a.startTime), Number(a.endTime)]).toEqual([s.start, s.end]);
  });

  it('C-04 proposal ids count up from 1', async () => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    await (await s.gov.createProposal(uuids(2), [s.voters[0].address], 1, now + 10, now + 100, 0, GAS)).wait();
    expect(await s.gov.proposalCount()).toBe(2n);
    expect(Number((await s.gov.getProposal(2)).itemCount)).toBe(2);
  });

  it('C-05 only the Project Manager can create a proposal', async () => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    const asMember = s.gov.connect(s.voters[0]) as Contract;
    await expectRevert(asMember.createProposal(uuids(2), [s.voters[0].address], 1, now + 10, now + 100, 0, GAS), 'NotProjectManager');
  });

  // Every invalid parameter combination must be refused with InvalidParameters.
  const bad: Array<[string, (now: number, v: string[]) => unknown[]]> = [
    ['C-06a only 1 item', (n, v) => [uuids(1), v, 1, n + 10, n + 100, 0]],
    ['C-06b 33 items', (n, v) => [uuids(33), v, 1, n + 10, n + 100, 0]],
    ['C-06c no voters', (n) => [uuids(3), [], 1, n + 10, n + 100, 0]],
    ['C-06d 201 voters', (n) => [uuids(3), Array.from({ length: 201 }, (_, i) => '0x' + (i + 1).toString(16).padStart(40, '0')), 1, n + 10, n + 100, 0]],
    ['C-06e a voter is the zero address', (n, v) => [uuids(3), [v[0], ZeroAddress], 1, n + 10, n + 100, 0]],
    ['C-06f the same voter twice', (n, v) => [uuids(3), [v[0], v[0]], 1, n + 10, n + 100, 0]],
    ['C-06g maxSelections is 0', (n, v) => [uuids(3), v, 0, n + 10, n + 100, 0]],
    ['C-06h maxSelections is above the item count', (n, v) => [uuids(3), v, 4, n + 10, n + 100, 0]],
    ['C-06i end time equals start time', (n, v) => [uuids(3), v, 1, n + 50, n + 50, 0]],
    ['C-06j end time before start time', (n, v) => [uuids(3), v, 1, n + 100, n + 50, 0]],
    ['C-06k end time already in the past', (n, v) => [uuids(3), v, 1, n - 500, n - 100, 0]],
    ['C-06l quorum above the number of voters', (n, v) => [uuids(3), v, 1, n + 10, n + 100, v.length + 1]],
  ];
  it.each(bad)('%s is refused with InvalidParameters', async (_label, build) => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    const addresses = [s.voters[0].address, s.voters[1].address];
    await expectRevert(s.gov.createProposal(...(build(now, addresses) as [any]), GAS), 'InvalidParameters');
  });

  // The edges of the allowed ranges must be accepted.
  const good: Array<[string, (now: number, v: string[]) => unknown[]]> = [
    ['C-07a 2 items (the minimum)', (n, v) => [uuids(2), v, 1, n + 10, n + 100, 0]],
    ['C-07b 32 items (the maximum)', (n, v) => [uuids(32), v, 32, n + 10, n + 100, 0]],
    ['C-07c maxSelections equal to the item count', (n, v) => [uuids(3), v, 3, n + 10, n + 100, 0]],
    ['C-07d quorum equal to the number of voters', (n, v) => [uuids(3), v, 1, n + 10, n + 100, v.length]],
    ['C-07e quorum 0 (no quorum)', (n, v) => [uuids(3), v, 1, n + 10, n + 100, 0]],
    ['C-07f start time in the past is allowed when the end is in the future', (n, v) => [uuids(3), v, 1, n - 100, n + 100, 0]],
  ];
  it.each(good)('%s is accepted', async (_label, build) => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    const addresses = [s.voters[0].address, s.voters[1].address];
    await (await s.gov.createProposal(...(build(now, addresses) as [any]), GAS)).wait();
    expect(await s.gov.proposalCount()).toBe(2n);
  });

  it('C-07g 200 voters (the maximum) are accepted', async () => {
    const s = await setupScenario();
    const now = await latestTime(s.provider);
    const many = Array.from({ length: 200 }, (_, i) => '0x' + (i + 1).toString(16).padStart(40, '0'));
    // 200 voters need a lot of storage writes, so give this one transaction a bigger gas limit (the biggest proposal costs about 9.9 million gas, below the 16.7 million per-transaction cap).
    await (await s.gov.createProposal(uuids(3), many, 1, now + 10, now + 100, 0, { gasLimit: 15_000_000 })).wait();
    expect(Number((await s.gov.getProposal(2)).voterCount)).toBe(200);
  });

  it('C-08 a proposal that does not exist is reported as ProposalNotFound', async () => {
    const s = await setupScenario();
    await expectRevert(s.gov.getProposal(0), 'ProposalNotFound');
    await expectRevert(s.gov.getProposal(99), 'ProposalNotFound');
    await expectRevert(s.gov.openProposal(99, GAS), 'ProposalNotFound');
  });

  it('C-09 item references are the keccak256 hash of the item uuid, not readable text', async () => {
    const s = await setupScenario({ itemCount: 3 });
    const refs: string[] = await s.gov.getItemRefs(1);
    expect(refs).toEqual(s.itemUuids.map((u) => keccakId(u)));
    expect(refs.every((r) => /^0x[0-9a-f]{64}$/.test(r))).toBe(true);
  });
});
