// Security tests for the smart contract.
// The questions: Who is allowed to do what? Can anybody cheat, change a result, or take control?
// On a blockchain nothing can be taken back, so the rules inside the contract must be strict.

const { expect } = require('chai');
const { ethers } = require('hardhat');
const { itemRefs, deployContract, createProposal, openProposal, goToEnd, time } = require('../helpers');

describe('contract security', () => {
  it('lets only the Project Manager run a proposal, and has no way to change the manager', async () => {
    const setup = await deployContract();
    const { contract, alice, outsider } = setup;
    const proposal = await createProposal(setup);
    const now = await time.latest();

    // Everybody else is refused for every manager action.
    for (const stranger of [alice, outsider]) {
      await expect(contract.connect(stranger).createProposal(itemRefs(3), [alice.address], 1, now + 100, now + 200, 0)).to.be.revertedWithCustomError(contract, 'NotProjectManager');
      await expect(contract.connect(stranger).openProposal(proposal.id)).to.be.revertedWithCustomError(contract, 'NotProjectManager');
      await expect(contract.connect(stranger).closeProposal(proposal.id)).to.be.revertedWithCustomError(contract, 'NotProjectManager');
      await expect(contract.connect(stranger).finalise(proposal.id)).to.be.revertedWithCustomError(contract, 'NotProjectManager');
      await expect(contract.connect(stranger).markFailed(proposal.id)).to.be.revertedWithCustomError(contract, 'NotProjectManager');
    }

    // These are the names an owner-change function would usually have. None of them exists.
    const functionNames = contract.interface.fragments.filter((f) => f.type === 'function').map((f) => f.name);
    for (const dangerous of ['transferOwnership', 'setProjectManager', 'renounceOwnership', 'selfdestruct', 'upgradeTo', 'addVoter']) {
      expect(functionNames).to.not.include(dangerous);
    }
  });

  it('lets only people on the voter list vote, only once, and cannot be tricked with the ballot', async () => {
    const setup = await deployContract();
    const { contract, manager, alice } = setup;
    const proposal = await openProposal(setup, { maxSelections: 3 });

    // Being the manager gives no right to vote. The manager must be on the voter list like everybody else.
    await expect(contract.connect(manager).vote(proposal.id, [0])).to.be.revertedWithCustomError(contract, 'NotEligible');

    // The same item many times, or a huge ballot (200 picks), is refused.
    await expect(contract.connect(alice).vote(proposal.id, [0, 0, 0])).to.be.revertedWithCustomError(contract, 'DuplicateSelection');
    const hugeBallot = Array.from({ length: 200 }, (_, i) => i % 3);
    await expect(contract.connect(alice).vote(proposal.id, hugeBallot)).to.be.revertedWithCustomError(contract, 'TooManySelections');

    // One vote works. Trying again many times is refused, and only the first vote counted.
    await contract.connect(alice).vote(proposal.id, [0]);
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(contract.connect(alice).vote(proposal.id, [1])).to.be.revertedWithCustomError(contract, 'AlreadyVoted');
    }
    expect(await contract.getCounts(proposal.id)).to.deep.equal([1n, 0n, 0n]);
  });

  it('does not let anybody skip steps or call the outcome something it was not', async () => {
    const setup = await deployContract();
    const { contract, manager, alice } = setup;

    // Cannot close early to cut the voting short, and cannot finalise without closing first.
    const first = await openProposal(setup, { quorum: 4 });
    await contract.connect(alice).vote(first.id, [0]);
    await expect(contract.connect(manager).closeProposal(first.id)).to.be.revertedWithCustomError(contract, 'VotingStillOpen');
    await goToEnd(first);
    await expect(contract.connect(manager).finalise(first.id)).to.be.revertedWithCustomError(contract, 'InvalidState');

    // Closed with 1 ballot: quorum 4 was missed, so "finalise" is refused (it needs the quorum).
    await contract.connect(manager).closeProposal(first.id);
    await expect(contract.connect(manager).finalise(first.id)).to.be.revertedWithCustomError(contract, 'QuorumNotMet');

    // A proposal that reached its quorum cannot be called "failed".
    const second = await openProposal(setup, { quorum: 1 });
    await contract.connect(alice).vote(second.id, [0]);
    await goToEnd(second);
    await contract.connect(manager).closeProposal(second.id);
    await expect(contract.connect(manager).markFailed(second.id)).to.be.revertedWithCustomError(contract, 'QuorumMet');
  });

  it('holds no money: it refuses ether sent to it or together with a vote', async () => {
    const setup = await deployContract();
    const address = await setup.contract.getAddress();
    const proposal = await openProposal(setup);

    await expect(setup.outsider.sendTransaction({ to: address, value: 1000 })).to.be.reverted;
    await expect(setup.contract.connect(setup.alice).vote(proposal.id, [0], { value: 1 })).to.be.reverted;

    expect(await ethers.provider.getBalance(address)).to.equal(0);
  });
});
