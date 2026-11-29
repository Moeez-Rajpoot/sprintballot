// Unit tests: deploying the contract and creating proposals.

const { expect } = require('chai');
const { STATE, itemRefs, deployContract, createProposal } = require('../helpers');
const { time } = require('@nomicfoundation/hardhat-network-helpers');

describe('deploying and creating a proposal', () => {
  it('remembers the Project Manager, starts a proposal as a DRAFT and keeps all its settings', async () => {
    const setup = await deployContract();
    expect(await setup.contract.projectManager()).to.equal(setup.manager.address);
    expect(await setup.contract.proposalCount()).to.equal(0);

    // 3 items, 2 picks per voter, quorum 3
    const proposal = await createProposal(setup, { itemCount: 3, maxSelections: 2, quorum: 3 });
    const data = await setup.contract.getProposal(proposal.id);

    expect(proposal.id).to.equal(1);
    expect(data.state).to.equal(STATE.DRAFT);
    expect(data.maxSelections).to.equal(2);
    expect(data.quorum).to.equal(3);
    expect(data.voterCount).to.equal(4);
    expect(await setup.contract.getItemRefs(proposal.id)).to.deep.equal(itemRefs(3));
    expect(await setup.contract.getCounts(proposal.id)).to.deep.equal([0n, 0n, 0n]); // zero votes for every item
    expect(await setup.contract.isEligible(proposal.id, setup.alice.address)).to.equal(true);
    expect(await setup.contract.isEligible(proposal.id, setup.outsider.address)).to.equal(false);
  });

  it('refuses wrong settings', async () => {
    const setup = await deployContract();
    const now = await time.latest();
    const refused = (options) => expect(createProposal(setup, options)).to.be.revertedWithCustomError(setup.contract, 'InvalidParameters');

    await refused({ itemCount: 1 }); // fewer than 2 items
    await refused({ itemCount: 33 }); // more than 32 items
    await refused({ voters: [] }); // nobody may vote
    await refused({ maxSelections: 0 }); // 0 picks per voter
    await refused({ maxSelections: 4 }); // more picks than items (3)
    await refused({ startTime: now + 500, endTime: now + 500 }); // end is not after the start
    await refused({ startTime: now - 1000, endTime: now - 500 }); // already in the past
    await refused({ quorum: 5 }); // bigger than the number of voters (4)
    await refused({ voters: [setup.alice, setup.alice] }); // the same voter twice

    // Nothing refused was counted.
    expect(await setup.contract.proposalCount()).to.equal(0);
  });
});
