import { expect } from "chai";
import { ethers, artifacts } from "hardhat";
import { GOVERNANCE_ABI, ChainState } from "../../shared/governanceAbi";

// The compiled contract must match the shared ABI that the back end and front end use.
describe("ABI match with shared/governanceAbi.ts", () => {
  async function compiledFragments() {
    const artifact = await artifacts.readArtifact("BacklogGovernance");
    return ethers.Interface.from(artifact.abi).fragments.map((f) => f.format("full")).sort();
  }
  const sharedFragments = () =>
    ethers.Interface.from([...GOVERNANCE_ABI]).fragments.map((f) => f.format("full")).sort();

  it("has exactly the same functions, events, errors and constructor", async () => {
    expect(await compiledFragments()).to.deep.equal(sharedFragments());
  });

  it("detects a difference (sanity check of the comparison itself)", async () => {
    const changed = [...GOVERNANCE_ABI, "function extra()"];
    const fragments = ethers.Interface.from(changed).fragments.map((f) => f.format("full")).sort();
    expect(await compiledFragments()).to.not.deep.equal(fragments);
  });

  it("uses the same state numbers as the Solidity enum", async () => {
    const [pm, voter] = await ethers.getSigners();
    const c = await (await ethers.getContractFactory("BacklogGovernance")).deploy(pm.address);
    const now = (await ethers.provider.getBlock("latest"))!.timestamp;
    const refs = [ethers.id("a"), ethers.id("b")];
    await c.createProposal(refs, [voter.address], 1, now, now + 100, 0);
    expect((await c.getProposal(1)).state).to.equal(BigInt(ChainState.DRAFT));
    await c.openProposal(1);
    expect((await c.getProposal(1)).state).to.equal(BigInt(ChainState.OPEN));
    expect(ChainState).to.deep.include({ CLOSED: 2, FINALISED: 3, FAILED: 4 });
  });
});
