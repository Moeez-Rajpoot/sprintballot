// Unit tests: casting a vote.
// Each voter on the list gets ONE ballot. A ballot picks between 1 and "maxSelections" different items,
// and every picked item gets one vote. Items are picked by their position: 0 is the first item, 1 the second, and so on.

const { expect } = require('chai');
const { time } = require('@nomicfoundation/hardhat-network-helpers');
const { deployContract, createProposal, openProposal } = require('../helpers');

describe('casting a vote', () => {
  it('adds one vote to every picked item, adds up the votes of different voters and remembers the ballots', async () => {
    const setup = await deployContract();
    const proposal = await openProposal(setup);

    await expect(setup.contract.connect(setup.alice).vote(proposal.id, [0, 1])).to.emit(setup.contract, 'VoteCast');
    await setup.contract.connect(setup.bob).vote(proposal.id, [0]);
    await setup.contract.connect(setup.carol).vote(proposal.id, [0, 2]);

    expect(await setup.contract.getCounts(proposal.id)).to.deep.equal([3n, 1n, 1n]);
    expect((await setup.contract.getProposal(proposal.id)).ballots).to.equal(3);
    expect(await setup.contract.hasVoted(proposal.id, setup.alice.address)).to.equal(true);
    expect(await setup.contract.hasVoted(proposal.id, setup.dave.address)).to.equal(false);
  });

  it('refuses a second ballot, a person who is not on the list, and a vote outside the voting time', async () => {
    const setup = await deployContract();
    const { contract, alice, outsider } = setup;

    // Before the window starts: the proposal is open, but the clock has not reached the start time yet.
    const proposal = await createProposal(setup);
    await contract.connect(setup.manager).openProposal(proposal.id);
    await expect(contract.connect(alice).vote(proposal.id, [0])).to.be.revertedWithCustomError(contract, 'OutsideVotingWindow');

    // Inside the window: Alice can vote once, a second ballot is refused, an outsider is refused.
    await time.increaseTo(proposal.startTime);
    await contract.connect(alice).vote(proposal.id, [0]);
    await expect(contract.connect(alice).vote(proposal.id, [1])).to.be.revertedWithCustomError(contract, 'AlreadyVoted');
    await expect(contract.connect(outsider).vote(proposal.id, [0])).to.be.revertedWithCustomError(contract, 'NotEligible');

    // After the window ended
    await time.increaseTo(proposal.endTime);
    await expect(contract.connect(setup.bob).vote(proposal.id, [0])).to.be.revertedWithCustomError(contract, 'OutsideVotingWindow');
  });

  it('refuses bad ballots and leaves everything unchanged, so the voter can try again', async () => {
    const setup = await deployContract(); // 3 items, 2 picks allowed
    const { contract, alice } = setup;
    const proposal = await openProposal(setup);

    await expect(contract.connect(alice).vote(proposal.id, [])).to.be.revertedWithCustomError(contract, 'InvalidSelection'); // empty
    await expect(contract.connect(alice).vote(proposal.id, [0, 1, 2])).to.be.revertedWithCustomError(contract, 'TooManySelections');
    await expect(contract.connect(alice).vote(proposal.id, [3])).to.be.revertedWithCustomError(contract, 'InvalidSelection'); // no such item
    await expect(contract.connect(alice).vote(proposal.id, [1, 1])).to.be.revertedWithCustomError(contract, 'DuplicateSelection');

    // Nothing was counted, and Alice has not "used up" her ballot.
    expect(await contract.getCounts(proposal.id)).to.deep.equal([0n, 0n, 0n]);
    expect(await contract.hasVoted(proposal.id, alice.address)).to.equal(false);
    await contract.connect(alice).vote(proposal.id, [0, 1]);
    expect(await contract.getCounts(proposal.id)).to.deep.equal([1n, 1n, 0n]);
  });
});
