// Workflow tests: a whole proposal from start to end, the way the real app uses the contract.
//   create -> open -> people vote -> time passes -> close -> finalise (or mark as failed)

const { expect } = require('chai');
const { STATE, deployContract, createProposal, openProposal, goToEnd, time } = require('../helpers');

describe('the whole life of a proposal', () => {
  it('the happy path: enough people vote and the result is finalised and fixed', async () => {
    // 3 items, each voter may pick 2, quorum 3 (at least 3 of the 4 voters must vote)
    const setup = await deployContract();
    const { contract, manager, alice, bob, carol, dave } = setup;
    const proposal = await createProposal(setup, { itemCount: 3, maxSelections: 2, quorum: 3 });

    // The Project Manager opens it, and the voting time begins.
    await contract.connect(manager).openProposal(proposal.id);
    await time.increaseTo(proposal.startTime);

    // Three of the four voters vote. Dave does not, which is fine because the quorum (3) is reached.
    await contract.connect(alice).vote(proposal.id, [0, 1]);
    await contract.connect(bob).vote(proposal.id, [0]);
    await contract.connect(carol).vote(proposal.id, [0, 2]);
    expect(await contract.getCounts(proposal.id)).to.deep.equal([3n, 1n, 1n]);

    // The time is over. Close and finalise.
    await goToEnd(proposal);
    await contract.connect(manager).closeProposal(proposal.id);
    await contract.connect(manager).finalise(proposal.id);

    const result = await contract.getResult(proposal.id);
    expect(Number((await contract.getProposal(proposal.id)).state)).to.equal(STATE.FINALISED);
    expect(result.counts).to.deep.equal([3n, 1n, 1n]);
    expect(result.ballots).to.equal(3);
    expect(await contract.hasVoted(proposal.id, dave.address)).to.equal(false);

    // Nobody can change a finalised result any more.
    await expect(contract.connect(dave).vote(proposal.id, [1])).to.be.reverted;
    await expect(contract.connect(manager).markFailed(proposal.id)).to.be.reverted;
    expect((await contract.getResult(proposal.id)).resultHash).to.equal(result.resultHash);
  });

  it('the failure path: too few people vote, so it cannot be finalised but can be marked as failed', async () => {
    // Quorum 3, but only Alice votes
    const setup = await deployContract();
    const { contract, manager, alice } = setup;
    const proposal = await openProposal(setup, { quorum: 3 });
    await contract.connect(alice).vote(proposal.id, [0, 1]);
    await goToEnd(proposal);
    await contract.connect(manager).closeProposal(proposal.id);

    await expect(contract.connect(manager).finalise(proposal.id)).to.be.revertedWithCustomError(contract, 'QuorumNotMet');
    await contract.connect(manager).markFailed(proposal.id);

    // It is FAILED, there is no official result, but the votes can still be read.
    expect(Number((await contract.getProposal(proposal.id)).state)).to.equal(STATE.FAILED);
    expect(await contract.getCounts(proposal.id)).to.deep.equal([1n, 1n, 0n]);
  });
});
