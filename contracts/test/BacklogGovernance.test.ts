import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";
import { itemRef, parseProposalCreated, getGovernance, decodeContractError } from "../src/client";

const DRAFT = 0, OPEN = 1, CLOSED = 2, FINALISED = 3, FAILED = 4;

// Deploys a fresh contract. Account #0 is the Project Manager, #1..#5 are voters, #9 is an outsider.
async function deployFixture() {
  const signers = await ethers.getSigners();
  const [pm, alice, bob, carol, dave, erin] = signers;
  const outsider = signers[9];
  const c = await (await ethers.getContractFactory("BacklogGovernance")).deploy(pm.address);
  const voters = [alice, bob, carol, dave, erin];
  return { c, pm, alice, bob, carol, dave, erin, outsider, voters };
}

const refs = (n: number) => Array.from({ length: n }, (_, i) => itemRef(`item-${i}`));
const addrs = (n: number) => Array.from({ length: n }, (_, i) => ethers.getAddress("0x" + (i + 1).toString(16).padStart(40, "0")));

// Creates a proposal with 4 items, 5 voters, max 2 selections. Voting window: now+100 .. now+1000.
async function createDefault(f: Awaited<ReturnType<typeof deployFixture>>, quorum = 3, maxSelections = 2) {
  const now = await time.latest();
  const start = now + 100, end = now + 1000;
  await f.c.createProposal(refs(4), f.voters.map((v) => v.address), maxSelections, start, end, quorum);
  return { id: 1n, start, end };
}

// Creates the default proposal and opens it, then moves time into the voting window.
async function openAndStarted(f: Awaited<ReturnType<typeof deployFixture>>, quorum = 3, maxSelections = 2) {
  const p = await createDefault(f, quorum, maxSelections);
  await f.c.openProposal(p.id);
  await time.increaseTo(p.start);
  return p;
}

describe("BacklogGovernance", () => {
  describe("deployment", () => {
    it("sets the project manager and starts with no proposals", async () => {
      const { c, pm } = await loadFixture(deployFixture);
      expect(await c.projectManager()).to.equal(pm.address);
      expect(await c.proposalCount()).to.equal(0n);
    });

    it("holds no ether and refuses to receive any", async () => {
      const { c, alice } = await loadFixture(deployFixture);
      await expect(alice.sendTransaction({ to: await c.getAddress(), value: 1n })).to.be.reverted;
      expect(await ethers.provider.getBalance(await c.getAddress())).to.equal(0n);
    });
  });

  describe("createProposal", () => {
    it("lets the Project Manager create a DRAFT proposal with id 1, then 2", async () => {
      const f = await loadFixture(deployFixture);
      const now = await time.latest();
      const args = [refs(3), f.voters.map((v) => v.address), 2, now + 10, now + 100, 3] as const;
      await expect(f.c.createProposal(...args))
        .to.emit(f.c, "ProposalCreated").withArgs(1n, 3, 2, now + 10, now + 100, 3, 5);
      await f.c.createProposal(...args);
      expect(await f.c.proposalCount()).to.equal(2n);
      const p = await f.c.getProposal(1);
      expect(p.state).to.equal(DRAFT);
      expect([p.itemCount, p.maxSelections, p.quorum, p.ballots, p.voterCount]).to.deep.equal([3n, 2n, 3n, 0n, 5n]);
      expect(p.startTime).to.equal(BigInt(now + 10));
      expect(p.endTime).to.equal(BigInt(now + 100));
      expect(await f.c.getItemRefs(1)).to.deep.equal(refs(3));
      expect(await f.c.getVoters(1)).to.deep.equal(f.voters.map((v) => v.address));
      expect(await f.c.getCounts(1)).to.deep.equal([0n, 0n, 0n]);
    });

    it("rejects a caller who is not the Project Manager", async () => {
      const f = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(f.c.connect(f.alice).createProposal(refs(2), [f.bob.address], 1, now, now + 100, 0))
        .to.be.revertedWithCustomError(f.c, "NotProjectManager");
    });

    describe("parameter rules", () => {
      // Valid defaults. Each test changes one thing.
      async function tryCreate(over: Partial<{ items: number; voters: string[]; max: number; startOffset: number; endOffset: number; quorum: number }>) {
        const f = await loadFixture(deployFixture);
        const now = await time.latest();
        const o = { items: 3, voters: f.voters.map((v) => v.address), max: 2, startOffset: 10, endOffset: 100, quorum: 2, ...over };
        return { f, call: f.c.createProposal(refs(o.items), o.voters, o.max, now + o.startOffset, now + o.endOffset, o.quorum) };
      }
      const bad = async (over: Parameters<typeof tryCreate>[0]) => {
        const { f, call } = await tryCreate(over);
        await expect(call).to.be.revertedWithCustomError(f.c, "InvalidParameters");
      };
      const good = async (over: Parameters<typeof tryCreate>[0]) => {
        const { f, call } = await tryCreate(over);
        await expect(call).to.emit(f.c, "ProposalCreated");
      };

      it("rejects fewer than 2 items", () => bad({ items: 1, max: 1 }));
      it("rejects zero items", () => bad({ items: 0, max: 1 }));
      it("accepts exactly 2 items", () => good({ items: 2, max: 1 }));
      it("accepts exactly 32 items", () => good({ items: 32, max: 5 }));
      it("rejects more than 32 items", () => bad({ items: 33, max: 5 }));

      it("rejects no voters", () => bad({ voters: [], quorum: 0 }));
      it("accepts one voter", () => good({ voters: addrs(1), quorum: 1 }));
      it("accepts exactly 200 voters", () => good({ voters: addrs(200), quorum: 100 }));
      it("rejects 201 voters", () => bad({ voters: addrs(201), quorum: 100 }));
      it("rejects the zero address as a voter", () => bad({ voters: [addrs(1)[0], ethers.ZeroAddress], quorum: 0 }));
      it("rejects a repeated voter", () => bad({ voters: [addrs(2)[0], addrs(2)[1], addrs(2)[0]], quorum: 0 }));

      it("rejects maxSelections of 0", () => bad({ max: 0 }));
      it("accepts maxSelections equal to the item count", () => good({ items: 3, max: 3 }));
      it("rejects maxSelections above the item count", () => bad({ items: 3, max: 4 }));

      it("rejects endTime equal to startTime", () => bad({ startOffset: 50, endOffset: 50 }));
      it("rejects endTime before startTime", () => bad({ startOffset: 50, endOffset: 40 }));
      it("rejects endTime already in the past", () => bad({ startOffset: -100, endOffset: -10 }));
      it("accepts a start time in the past if the end is in the future", () => good({ startOffset: -100, endOffset: 100 }));

      it("accepts quorum 0 (no quorum)", () => good({ quorum: 0 }));
      it("accepts quorum equal to the number of voters", () => good({ quorum: 5 }));
      it("rejects quorum above the number of voters", () => bad({ quorum: 6 }));
    });
  });

  describe("openProposal", () => {
    it("moves DRAFT to OPEN and emits ProposalOpened", async () => {
      const f = await loadFixture(deployFixture);
      await createDefault(f);
      await expect(f.c.openProposal(1)).to.emit(f.c, "ProposalOpened").withArgs(1n);
      expect((await f.c.getProposal(1)).state).to.equal(OPEN);
    });

    it("rejects a caller who is not the Project Manager", async () => {
      const f = await loadFixture(deployFixture);
      await createDefault(f);
      await expect(f.c.connect(f.alice).openProposal(1)).to.be.revertedWithCustomError(f.c, "NotProjectManager");
    });

    it("rejects opening twice", async () => {
      const f = await loadFixture(deployFixture);
      await createDefault(f);
      await f.c.openProposal(1);
      await expect(f.c.openProposal(1)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects an unknown proposal id", async () => {
      const { c } = await loadFixture(deployFixture);
      await expect(c.openProposal(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
    });
  });

  describe("vote", () => {
    it("records a valid ballot, counts one vote per picked item and emits VoteCast", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await expect(f.c.connect(f.alice).vote(p.id, [0, 2]))
        .to.emit(f.c, "VoteCast").withArgs(1n, f.alice.address, [0, 2]);
      await f.c.connect(f.bob).vote(p.id, [2]);
      expect(await f.c.getCounts(p.id)).to.deep.equal([1n, 0n, 2n, 0n]);
      expect((await f.c.getProposal(p.id)).ballots).to.equal(2n);
      expect(await f.c.hasVoted(p.id, f.alice.address)).to.equal(true);
      expect(await f.c.hasVoted(p.id, f.carol.address)).to.equal(false);
      expect(await f.c.getBallot(p.id, f.alice.address)).to.deep.equal([0n, 2n]);
      expect(await f.c.getBallot(p.id, f.carol.address)).to.deep.equal([]);
    });

    it("reports who is eligible", async () => {
      const f = await loadFixture(deployFixture);
      const p = await createDefault(f);
      expect(await f.c.isEligible(p.id, f.alice.address)).to.equal(true);
      expect(await f.c.isEligible(p.id, f.outsider.address)).to.equal(false);
    });

    it("rejects a vote while the proposal is still DRAFT", async () => {
      const f = await loadFixture(deployFixture);
      const p = await createDefault(f);
      await time.increaseTo(p.start);
      await expect(f.c.connect(f.alice).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects a vote on an unknown proposal", async () => {
      const f = await loadFixture(deployFixture);
      await expect(f.c.connect(f.alice).vote(7, [0])).to.be.revertedWithCustomError(f.c, "ProposalNotFound");
    });

    describe("voting window", () => {
      it("rejects a vote before the start time", async () => {
        const f = await loadFixture(deployFixture);
        const p = await createDefault(f);
        await f.c.openProposal(p.id);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "OutsideVotingWindow");
      });

      it("accepts a vote exactly at the start time", async () => {
        const f = await loadFixture(deployFixture);
        const p = await createDefault(f);
        await f.c.openProposal(p.id);
        await time.setNextBlockTimestamp(p.start);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.emit(f.c, "VoteCast");
      });

      it("accepts a vote in the last second before the end time", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await time.setNextBlockTimestamp(p.end - 1);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.emit(f.c, "VoteCast");
      });

      it("rejects a vote exactly at the end time", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await time.setNextBlockTimestamp(p.end);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "OutsideVotingWindow");
      });

      it("rejects a late vote after the end time (still OPEN, not yet closed)", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await time.increaseTo(p.end + 500);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "OutsideVotingWindow");
      });

      it("rejects a vote after the proposal is CLOSED", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await time.increaseTo(p.end);
        await f.c.closeProposal(p.id);
        await expect(f.c.connect(f.alice).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "InvalidState");
      });
    });

    describe("eligibility", () => {
      it("rejects someone who is not on the voter list", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.outsider).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "NotEligible");
      });

      it("rejects the Project Manager if they are not on the voter list", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.pm).vote(p.id, [0])).to.be.revertedWithCustomError(f.c, "NotEligible");
      });

      it("rejects a second vote from the same member and keeps the first ballot", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await f.c.connect(f.alice).vote(p.id, [0]);
        await expect(f.c.connect(f.alice).vote(p.id, [1])).to.be.revertedWithCustomError(f.c, "AlreadyVoted");
        expect(await f.c.getCounts(p.id)).to.deep.equal([1n, 0n, 0n, 0n]);
      });

      it("lets every member vote once", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        for (const v of f.voters) await f.c.connect(v).vote(p.id, [1]);
        expect((await f.c.getProposal(p.id)).ballots).to.equal(5n);
        expect(await f.c.getCounts(p.id)).to.deep.equal([0n, 5n, 0n, 0n]);
      });
    });

    describe("selections", () => {
      it("accepts exactly maxSelections picks", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f, 3, 2);
        await expect(f.c.connect(f.alice).vote(p.id, [3, 1])).to.emit(f.c, "VoteCast");
      });

      it("rejects an empty ballot with InvalidSelection", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.alice).vote(p.id, [])).to.be.revertedWithCustomError(f.c, "InvalidSelection");
      });

      it("rejects more picks than maxSelections", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f, 3, 2);
        await expect(f.c.connect(f.alice).vote(p.id, [0, 1, 2])).to.be.revertedWithCustomError(f.c, "TooManySelections");
      });

      it("rejects an index equal to the item count", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.alice).vote(p.id, [4])).to.be.revertedWithCustomError(f.c, "InvalidSelection");
      });

      it("rejects a very large index", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.alice).vote(p.id, [255])).to.be.revertedWithCustomError(f.c, "InvalidSelection");
      });

      it("rejects the same item picked twice", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.alice).vote(p.id, [1, 1])).to.be.revertedWithCustomError(f.c, "DuplicateSelection");
      });

      it("a rejected ballot changes nothing and the member can still vote correctly", async () => {
        const f = await loadFixture(deployFixture);
        const p = await openAndStarted(f);
        await expect(f.c.connect(f.alice).vote(p.id, [0, 0])).to.be.reverted;
        expect(await f.c.hasVoted(p.id, f.alice.address)).to.equal(false);
        expect(await f.c.getCounts(p.id)).to.deep.equal([0n, 0n, 0n, 0n]);
        await expect(f.c.connect(f.alice).vote(p.id, [0, 1])).to.emit(f.c, "VoteCast");
      });

      it("handles all 32 candidates, including positions above 7 and 31", async () => {
        const f = await loadFixture(deployFixture);
        const now = await time.latest();
        await f.c.createProposal(refs(32), [f.alice.address, f.bob.address], 32, now, now + 1000, 0);
        await f.c.openProposal(1);
        await f.c.connect(f.alice).vote(1, [31, 8, 0, 9, 16]);
        await expect(f.c.connect(f.bob).vote(1, [9, 31, 9])).to.be.revertedWithCustomError(f.c, "DuplicateSelection");
        await expect(f.c.connect(f.bob).vote(1, [32])).to.be.revertedWithCustomError(f.c, "InvalidSelection");
        const counts = await f.c.getCounts(1);
        expect([counts[0], counts[8], counts[9], counts[16], counts[31], counts[1]]).to.deep.equal([1n, 1n, 1n, 1n, 1n, 0n]);
      });
    });
  });

  describe("closeProposal", () => {
    it("rejects closing before the end time", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await expect(f.c.closeProposal(p.id)).to.be.revertedWithCustomError(f.c, "VotingStillOpen");
    });

    it("closes at or after the end time and emits ProposalClosed", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await time.setNextBlockTimestamp(p.end);
      await expect(f.c.closeProposal(p.id)).to.emit(f.c, "ProposalClosed").withArgs(1n);
      expect((await f.c.getProposal(p.id)).state).to.equal(CLOSED);
    });

    it("rejects a caller who is not the Project Manager", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await time.increaseTo(p.end);
      await expect(f.c.connect(f.alice).closeProposal(p.id)).to.be.revertedWithCustomError(f.c, "NotProjectManager");
    });

    it("rejects closing a DRAFT proposal", async () => {
      const f = await loadFixture(deployFixture);
      const p = await createDefault(f);
      await time.increaseTo(p.end);
      await expect(f.c.closeProposal(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects closing twice", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await time.increaseTo(p.end);
      await f.c.closeProposal(p.id);
      await expect(f.c.closeProposal(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });
  });

  describe("finalise", () => {
    async function closedWithVotes(f: Awaited<ReturnType<typeof deployFixture>>, quorum: number, voting: number) {
      const p = await openAndStarted(f, quorum);
      for (let i = 0; i < voting; i++) await f.c.connect(f.voters[i]).vote(p.id, i % 2 === 0 ? [0, 1] : [1]);
      await time.increaseTo(p.end);
      await f.c.closeProposal(p.id);
      return p;
    }

    it("finalises when ballots meet the quorum, storing the result hash", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 3, 3); // alice [0,1], bob [1], carol [0,1] -> counts 2,3,0,0
      const expectedCounts = [2n, 3n, 0n, 0n];
      const expectedHash = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "bytes32[]", "uint32[]", "uint32"], [1n, refs(4), expectedCounts, 3n])
      );
      await expect(f.c.finalise(p.id)).to.emit(f.c, "ProposalFinalised").withArgs(1n, expectedCounts, 3n, expectedHash);
      const info = await f.c.getProposal(p.id);
      expect(info.state).to.equal(FINALISED);
      expect(info.resultHash).to.equal(expectedHash);
    });

    it("finalises with quorum 0 even when nobody voted", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 0, 0);
      await f.c.finalise(p.id);
      expect((await f.c.getProposal(p.id)).state).to.equal(FINALISED);
    });

    it("rejects finalising while the proposal is still OPEN (before close)", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f, 0);
      await time.increaseTo(p.end);
      await expect(f.c.finalise(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects finalising a DRAFT proposal", async () => {
      const f = await loadFixture(deployFixture);
      await createDefault(f, 0);
      await expect(f.c.finalise(1)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects finalising when the quorum was not met", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 3, 2);
      await expect(f.c.finalise(p.id)).to.be.revertedWithCustomError(f.c, "QuorumNotMet");
      expect((await f.c.getProposal(p.id)).state).to.equal(CLOSED);
    });

    it("rejects a caller who is not the Project Manager", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 1, 1);
      await expect(f.c.connect(f.alice).finalise(p.id)).to.be.revertedWithCustomError(f.c, "NotProjectManager");
    });

    it("rejects finalising twice", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 1, 1);
      await f.c.finalise(p.id);
      await expect(f.c.finalise(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("gives different hashes for different results", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 1, 1);
      await f.c.finalise(p.id);
      const first = (await f.c.getProposal(1)).resultHash;
      const now = await time.latest();
      await f.c.createProposal(refs(4), f.voters.map((v) => v.address), 2, now, now + 100, 0);
      await f.c.openProposal(2);
      await f.c.connect(f.alice).vote(2, [3]);
      await time.increase(200);
      await f.c.closeProposal(2);
      await f.c.finalise(2);
      expect((await f.c.getProposal(2)).resultHash).to.not.equal(first);
    });
  });

  describe("markFailed", () => {
    async function closedWithVotes(f: Awaited<ReturnType<typeof deployFixture>>, quorum: number, voting: number) {
      const p = await openAndStarted(f, quorum);
      for (let i = 0; i < voting; i++) await f.c.connect(f.voters[i]).vote(p.id, [0]);
      await time.increaseTo(p.end);
      await f.c.closeProposal(p.id);
      return p;
    }

    it("marks a closed proposal FAILED when ballots are below the quorum", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 3, 2);
      await expect(f.c.markFailed(p.id)).to.emit(f.c, "ProposalFailed").withArgs(1n, 2n, 3n);
      expect((await f.c.getProposal(p.id)).state).to.equal(FAILED);
    });

    it("rejects markFailed when the quorum was met", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 2, 2);
      await expect(f.c.markFailed(p.id)).to.be.revertedWithCustomError(f.c, "QuorumMet");
    });

    it("rejects markFailed with quorum 0 (nothing can fail)", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 0, 0);
      await expect(f.c.markFailed(p.id)).to.be.revertedWithCustomError(f.c, "QuorumMet");
    });

    it("rejects markFailed before the proposal is CLOSED", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f, 3);
      await time.increaseTo(p.end);
      await expect(f.c.markFailed(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });

    it("rejects a caller who is not the Project Manager", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 3, 1);
      await expect(f.c.connect(f.alice).markFailed(p.id)).to.be.revertedWithCustomError(f.c, "NotProjectManager");
    });

    it("rejects markFailed twice, and finalise after FAILED", async () => {
      const f = await loadFixture(deployFixture);
      const p = await closedWithVotes(f, 3, 1);
      await f.c.markFailed(p.id);
      await expect(f.c.markFailed(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
      await expect(f.c.finalise(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState");
    });
  });

  describe("reading results", () => {
    it("getResult works once FINALISED and matches the stored data", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f, 1);
      await f.c.connect(f.alice).vote(p.id, [2]);
      await time.increaseTo(p.end);
      await f.c.closeProposal(p.id);
      await f.c.finalise(p.id);
      const r = await f.c.getResult(p.id);
      expect(r.counts).to.deep.equal([0n, 0n, 1n, 0n]);
      expect(r.ballots).to.equal(1n);
      expect(r.resultHash).to.equal((await f.c.getProposal(p.id)).resultHash);
    });

    it("getResult reverts in DRAFT, OPEN, CLOSED and FAILED", async () => {
      const f = await loadFixture(deployFixture);
      const p = await createDefault(f, 3);
      await expect(f.c.getResult(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState"); // DRAFT
      await f.c.openProposal(p.id);
      await expect(f.c.getResult(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState"); // OPEN
      await time.increaseTo(p.end);
      await f.c.closeProposal(p.id);
      await expect(f.c.getResult(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState"); // CLOSED
      await f.c.markFailed(p.id);
      await expect(f.c.getResult(p.id)).to.be.revertedWithCustomError(f.c, "InvalidState"); // FAILED
    });

    it("getCounts works in any state, including while voting is open", async () => {
      const f = await loadFixture(deployFixture);
      const p = await openAndStarted(f);
      await f.c.connect(f.alice).vote(p.id, [1, 3]);
      expect(await f.c.getCounts(p.id)).to.deep.equal([0n, 1n, 0n, 1n]);
    });

    it("getProposal and the other readers revert for an unknown id (including 0)", async () => {
      const { c, alice } = await loadFixture(deployFixture);
      await expect(c.getProposal(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getProposal(0)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getItemRefs(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getVoters(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getCounts(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getResult(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.getBallot(1, alice.address)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.hasVoted(1, alice.address)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.isEligible(1, alice.address)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.closeProposal(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.finalise(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
      await expect(c.markFailed(1)).to.be.revertedWithCustomError(c, "ProposalNotFound");
    });
  });

  describe("independent proposals", () => {
    it("keeps votes and states separate between two proposals", async () => {
      const f = await loadFixture(deployFixture);
      const now = await time.latest();
      const voters = f.voters.map((v) => v.address);
      await f.c.createProposal(refs(3), voters, 1, now, now + 1000, 0);
      await f.c.createProposal(refs(3), voters, 1, now, now + 1000, 0);
      await f.c.openProposal(1);
      await f.c.connect(f.alice).vote(1, [0]);
      expect(await f.c.getCounts(2)).to.deep.equal([0n, 0n, 0n]);
      expect((await f.c.getProposal(2)).state).to.equal(DRAFT);
      await expect(f.c.connect(f.alice).vote(2, [0])).to.be.revertedWithCustomError(f.c, "InvalidState");
    });
  });

  describe("typed client (src/client.ts)", () => {
    it("itemRef is keccak256 of the uuid text", () => {
      const uuid = "3f2b8c1e-0000-4000-8000-000000000001";
      expect(itemRef(uuid)).to.equal(ethers.keccak256(ethers.toUtf8Bytes(uuid)));
      expect(itemRef(uuid)).to.equal(ethers.id(uuid));
    });

    it("getGovernance + parseProposalCreated work end to end", async () => {
      const f = await loadFixture(deployFixture);
      const g = getGovernance(f.pm, await f.c.getAddress());
      const now = await time.latest();
      const tx = await g.createProposal([itemRef("a"), itemRef("b")], [f.alice.address], 1, now, now + 100, 1);
      const receipt = (await tx.wait())!;
      const created = parseProposalCreated(receipt);
      expect(created.id).to.equal(1n);
      expect(created.itemCount).to.equal(2);
      expect(created.quorum).to.equal(1);
      expect(created.voterCount).to.equal(1);
      expect(await g.projectManager()).to.equal(f.pm.address);
      const reader = getGovernance(ethers.provider, await f.c.getAddress());
      expect((await reader.getProposal(1)).voterCount).to.equal(1n);
    });

    it("parseProposalCreated throws when the receipt has no such event", async () => {
      const f = await loadFixture(deployFixture);
      const g = getGovernance(f.pm, await f.c.getAddress());
      const now = await time.latest();
      await g.createProposal([itemRef("a"), itemRef("b")], [f.alice.address], 1, now, now + 100, 0);
      const receipt = (await (await g.openProposal(1)).wait())!;
      expect(() => parseProposalCreated(receipt)).to.throw("ProposalCreated event not found");
    });

    it("decodeContractError returns the custom error name", async () => {
      const f = await loadFixture(deployFixture);
      const g = getGovernance(f.alice, await f.c.getAddress());
      try {
        await g.openProposal(1);
        expect.fail("should have reverted");
      } catch (e) {
        expect(decodeContractError(e)).to.equal("NotProjectManager");
      }
      expect(decodeContractError(new Error("plain"))).to.equal(null);
    });
  });
});
