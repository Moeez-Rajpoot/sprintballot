// Unit tests: the life of a proposal.
//
//   DRAFT --open--> OPEN --close (after the end time)--> CLOSED --finalise--> FINALISED
//                                                           \--markFailed--> FAILED
//
// Finalise needs enough ballots (the quorum). Mark as failed is only allowed when there were too few.

const { expect } = require('chai');
const { ethers } = require('hardhat');
const { STATE, itemRefs, deployContract, createProposal, openProposal, goToEnd } = require('../helpers');

// The state of a proposal, as a number.
async function stateOf(setup, id) {
  const data = await setup.contract.getProposal(id);
  return Number(data.state);
}

describe('opening and closing a proposal', () => {
  it('moves from DRAFT to OPEN, and from OPEN to CLOSED only after the end time', async () => {
    const setup = await deployContract();
    const { contract, manager, alice } = setup;
    const proposal = await createProposal(setup);

    await expect(contract.connect(manager).openProposal(proposal.id)).to.emit(contract, 'ProposalOpened');
    expect(await stateOf(setup, proposal.id)).to.equal(STATE.OPEN);

    // Opening twice is refused, and closing too early is refused.
    await expect(contract.connect(manager).openProposal(proposal.id)).to.be.revertedWithCustomError(contract, 'InvalidState');
    await expect(contract.connect(manager).closeProposal(proposal.id)).to.be.revertedWithCustomError(contract, 'VotingStillOpen');

    await goToEnd(proposal);
    await contract.connect(manager).closeProposal(proposal.id);
    expect(await stateOf(setup, proposal.id)).to.equal(STATE.CLOSED);

    // A closed proposal takes no more votes.
    await expect(contract.connect(alice).vote(proposal.id, [0])).to.be.revertedWithCustomError(contract, 'InvalidState');
  });

  it('refuses a proposal that does not exist', async () => {
    const setup = await deployContract();

    await expect(setup.contract.connect(setup.manager).openProposal(1)).to.be.revertedWithCustomError(setup.contract, 'ProposalNotFound');
    await expect(setup.contract.getProposal(0)).to.be.revertedWithCustomError(setup.contract, 'ProposalNotFound');
  });
});

describe('finalising a proposal', () => {
  it('finalises when the quorum is reached and stores a result hash that anybody can check', async () => {
    // Quorum 2. Alice picks items 0 and 1, Bob picks item 0.
    const setup = await deployContract();
    const { contract, manager, alice, bob } = setup;
    const proposal = await openProposal(setup, { quorum: 2 });
    await contract.connect(alice).vote(proposal.id, [0, 1]);
    await contract.connect(bob).vote(proposal.id, [0]);
    await goToEnd(proposal);
    await contract.connect(manager).closeProposal(proposal.id);

    await contract.connect(manager).finalise(proposal.id);

    expect(await stateOf(setup, proposal.id)).to.equal(STATE.FINALISED);
    // Anybody can compute the same hash from the public numbers: keccak256(id, items, counts, ballots).
    const coder = ethers.AbiCoder.defaultAbiCoder();
    const expectedHash = ethers.keccak256(coder.encode(['uint256', 'bytes32[]', 'uint32[]', 'uint32'], [proposal.id, itemRefs(3), [2, 1, 0], 2]));
    expect((await contract.getResult(proposal.id)).resultHash).to.equal(expectedHash);

    // Finalising twice is refused.
    await expect(contract.connect(manager).finalise(proposal.id)).to.be.revertedWithCustomError(contract, 'InvalidState');
  });

  it('refuses to finalise when too few voted, and allows "mark as failed" instead', async () => {
    const setup = await deployContract();
    const { contract, manager, alice } = setup;
    const proposal = await openProposal(setup, { quorum: 3 });
    await contract.connect(alice).vote(proposal.id, [0]);
    await goToEnd(proposal);
    await contract.connect(manager).closeProposal(proposal.id);

    await expect(contract.connect(manager).finalise(proposal.id)).to.be.revertedWithCustomError(contract, 'QuorumNotMet');
    await expect(contract.connect(manager).markFailed(proposal.id)).to.emit(contract, 'ProposalFailed').withArgs(proposal.id, 1, 3);

    expect(await stateOf(setup, proposal.id)).to.equal(STATE.FAILED);
    // A failed proposal has no official result and cannot be finalised afterwards.
    await expect(contract.getResult(proposal.id)).to.be.revertedWithCustomError(contract, 'InvalidState');
    await expect(contract.connect(manager).finalise(proposal.id)).to.be.revertedWithCustomError(contract, 'InvalidState');
  });
});
