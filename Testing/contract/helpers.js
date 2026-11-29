// Shared helpers for the contract tests, so every test stays short and easy to read.

const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');

// The states of a proposal, with the same numbers as in the contract.
const STATE = { DRAFT: 0, OPEN: 1, CLOSED: 2, FINALISED: 3, FAILED: 4 };

// One item reference. In the real app this is a hash of the item id. Here we just make 32 bytes from a number.
function itemRef(number) {
  return ethers.zeroPadValue(ethers.toBeHex(number + 1), 32);
}

// A list of n item references.
function itemRefs(n) {
  const list = [];
  for (let i = 0; i < n; i++) {
    list.push(itemRef(i));
  }
  return list;
}

// Puts a fresh contract on the pretend blockchain and gives back the people we need:
//   manager  the Project Manager (owner of the contract)
//   voters   4 team members who may vote (alice, bob, carol, dave)
//   outsider a person who is NOT on any voter list
async function deployContract() {
  const [manager, alice, bob, carol, dave, outsider] = await ethers.getSigners();
  const Contract = await ethers.getContractFactory('BacklogGovernance');
  const contract = await Contract.connect(manager).deploy(manager.address);
  await contract.waitForDeployment();
  return { contract, manager, alice, bob, carol, dave, outsider, voters: [alice, bob, carol, dave] };
}

// Creates a proposal and gives back its id and its times.
// The voting window starts 100 seconds from now and lasts 1 hour. Everything can be changed with "options".
//   itemCount (default 3), maxSelections (default 2), quorum (default 0), voters (default the 4 voters)
async function createProposal(setup, options = {}) {
  const now = await time.latest();
  const startTime = options.startTime ?? now + 100;
  const endTime = options.endTime ?? startTime + 3600;
  const voterAddresses = (options.voters ?? setup.voters).map((v) => v.address);

  await setup.contract.connect(setup.manager).createProposal(
    itemRefs(options.itemCount ?? 3),
    voterAddresses,
    options.maxSelections ?? 2,
    startTime,
    endTime,
    options.quorum ?? 0,
  );

  const id = Number(await setup.contract.proposalCount());
  return { id, startTime, endTime };
}

// Creates a proposal, opens it, and moves the clock to the start of the voting window.
async function openProposal(setup, options = {}) {
  const proposal = await createProposal(setup, options);
  await setup.contract.connect(setup.manager).openProposal(proposal.id);
  await time.increaseTo(proposal.startTime);
  return proposal;
}

// Moves the clock to just after the end of the voting window.
async function goToEnd(proposal) {
  await time.increaseTo(proposal.endTime + 1);
}

module.exports = { STATE, itemRef, itemRefs, deployContract, createProposal, openProposal, goToEnd, time };
