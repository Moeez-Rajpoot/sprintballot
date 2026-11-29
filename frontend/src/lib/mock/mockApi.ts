// In-browser mock API used when NEXT_PUBLIC_MOCK=true.
// Stores state in localStorage and runs against the mock chain.
import { getAddress, id as keccakText, verifyMessage } from 'ethers';
import { ApiError } from '../errors';
import { getToken } from '../api/tokenStore';
import type { Api } from '../api/types';
import type { AppConfig, Decision, HistoryEntry, Item, Member, Proposal, ProposalStatus, Role } from '../types';
import { getChain, getDb, saveDb, uuid, type DbProposal, type DbUser } from './mockDb';
import { STATE, type ChainProposal } from './mockChain';
import { planSprint } from './mockSprint';
import { isoToUnix, unixToIso } from '../format';
import { INVALID_EMAIL_MESSAGE, isValidEmail } from '../email';

export const MOCK_CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

// The contract state (a number) -> the status text of a proposal.
const STATUS_OF_CHAIN_STATE: ProposalStatus[] = ['DRAFT', 'OPEN', 'CLOSED', 'FINALISED', 'FAILED'];

// =====================================================================
// Small helpers
// =====================================================================

// Stops with an error, like the real back end does.
function fail(status: number, code: string, message: string): never {
  throw new ApiError(status, code, message);
}

// A pretend network delay (5 milliseconds), so the "loading" states are visible and the tests stay realistic.
function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

// The logged-in user. The mock token looks like "mock-<user id>".
function currentUser(): DbUser {
  const token = getToken();
  if (!token) {
    fail(401, 'UNAUTHENTICATED', 'Please log in to continue.');
  }

  const user = getDb().users.find((candidate) => `mock-${candidate.id}` === token);
  if (!user) {
    fail(401, 'UNAUTHENTICATED', 'Please log in to continue.');
  }
  return user;
}

// The role of the logged-in user (or of `user`) in a project. A 404 when they are not a member.
function roleIn(projectId: string, user: DbUser = currentUser()): Role {
  const membership = getDb().members.find((member) => member.projectId === projectId && member.userId === user.id);
  if (!membership) {
    fail(404, 'NOT_FOUND', 'Project not found.');
  }
  return membership.role;
}

// The logged-in user must be the Project Manager of the project.
function requirePm(projectId: string) {
  if (roleIn(projectId) !== 'PROJECT_MANAGER') {
    fail(403, 'FORBIDDEN', 'Only the Project Manager can do this.');
  }
}

// Finds an item. The logged-in user must belong to the project of the item.
function findItem(itemId: string): Item {
  const item = getDb().items.find((candidate) => candidate.id === itemId);
  if (!item) {
    fail(404, 'NOT_FOUND', 'Item not found.');
  }
  roleIn(item.projectId);
  return item;
}

// Finds a sprint. The logged-in user must belong to the project of the sprint.
function findSprint(sprintId: string) {
  const sprint = getDb().sprints.find((candidate) => candidate.id === sprintId);
  if (!sprint) {
    fail(404, 'NOT_FOUND', 'Sprint not found.');
  }
  roleIn(sprint.projectId);
  return sprint;
}

// Finds a proposal. The logged-in user must belong to the project of the proposal.
function findProposal(proposalId: string): DbProposal {
  const proposal = getDb().proposals.find((candidate) => candidate.id === proposalId);
  if (!proposal) {
    fail(404, 'NOT_FOUND', 'Proposal not found.');
  }
  roleIn(proposal.projectId);
  return proposal;
}

// True when story points are a whole number from 1 to 100.
function isValidStoryPoints(storyPoints: number): boolean {
  return Number.isInteger(storyPoints) && storyPoints >= 1 && storyPoints <= 100;
}

// True when `target` can be reached from `from` by following dependencies.
// Used to find out whether a new dependency would make a loop.
function canReach(items: Item[], from: string, target: string, alreadyVisited = new Set<string>()): boolean {
  if (from === target) {
    return true;
  }
  if (alreadyVisited.has(from)) {
    return false;
  }
  alreadyVisited.add(from);

  const item = items.find((candidate) => candidate.id === from);
  if (!item) {
    return false;
  }
  for (const dependencyId of item.dependsOn) {
    if (canReach(items, dependencyId, target, alreadyVisited)) {
      return true;
    }
  }
  return false;
}

// =====================================================================
// Building proposals
// =====================================================================

// Builds the proposal JSON the way the real back end does.
function proposalJson(proposal: DbProposal): Proposal {
  const db = getDb();

  // The candidates, in the order they were chosen.
  const candidates = proposal.itemIds.map((itemId, position) => {
    const item = db.items.find((candidate) => candidate.id === itemId)!;
    return {
      itemId: itemId,
      position: position,
      itemRef: keccakText(itemId),
      title: item.title,
      storyPoints: item.storyPoints,
      dependsOn: item.dependsOn,
    };
  });

  // The proposal on the pretend chain (if it has been created there).
  let chainProposal: ChainProposal | undefined = undefined;
  if (proposal.onchainId) {
    chainProposal = getChain().data.proposals.find((candidate) => candidate.id === proposal.onchainId);
  }

  // The voters, and whether each one has voted.
  const voters = proposal.voterIds.map((userId) => {
    const user = db.users.find((candidate) => candidate.id === userId)!;

    let walletAddress = '';
    if (user.walletAddress) {
      walletAddress = user.walletAddress;
    }

    let hasVoted = false;
    if (chainProposal) {
      hasVoted = !!chainProposal.ballotsByVoter[walletAddress.toLowerCase()];
    }
    return { userId: userId, name: user.name, walletAddress: walletAddress, hasVoted: hasVoted };
  });

  // The vote counts are shown only after voting has ended.
  let counts: number[] | null = null;
  if (chainProposal) {
    const votingHasEnded =
      chainProposal.state === STATE.CLOSED || chainProposal.state === STATE.FINALISED || chainProposal.state === STATE.FAILED;
    if (votingHasEnded) {
      counts = [...chainProposal.counts];
    }
  }

  let ballots = 0;
  if (chainProposal) {
    ballots = chainProposal.ballots;
  }

  const sprint = db.sprints.find((candidate) => candidate.id === proposal.sprintId);

  return {
    id: proposal.id,
    projectId: proposal.projectId,
    title: proposal.title,
    sprintId: proposal.sprintId,
    status: proposal.status,
    sprintName: sprint?.name,
    capacity: sprint?.capacity,
    maxSelections: proposal.maxSelections,
    quorum: proposal.quorum,
    startTime: proposal.startTime,
    endTime: proposal.endTime,
    onchainId: proposal.onchainId,
    createTxHash: proposal.createTxHash,
    ballots: ballots,
    candidates: candidates,
    voters: voters,
    counts: counts,
    decision: proposal.decision,
    createdAt: proposal.createdAt,
  };
}

// Copies the state of the pretend chain into the proposal, and makes the decision when it is finalised.
function syncFromChain(proposal: DbProposal, txHash?: string) {
  const chain = getChain();

  // Link the proposal to the transaction that created it.
  if (txHash && proposal.onchainId === null && chain.data.txCreated[txHash]) {
    proposal.onchainId = chain.data.txCreated[txHash];
    proposal.createTxHash = txHash;
  }

  // Not created on the chain yet: nothing to read.
  if (proposal.onchainId === null) {
    return;
  }

  const onchain = chain.get(proposal.onchainId);
  proposal.status = STATUS_OF_CHAIN_STATE[onchain.state];

  // Finalised, and no decision yet: build the sprint from the votes.
  if (onchain.state === STATE.FINALISED && !proposal.decision) {
    const db = getDb();
    const sprint = db.sprints.find((candidate) => candidate.id === proposal.sprintId)!;
    const items = proposal.itemIds.map((itemId) => db.items.find((candidate) => candidate.id === itemId)!);

    // The votes by item id (the chain gives them by position).
    const votes: Record<string, number> = {};
    for (let position = 0; position < proposal.itemIds.length; position++) {
      votes[proposal.itemIds[position]] = onchain.counts[position];
    }

    const plan = planSprint(items, votes, sprint.capacity);

    let finalTxHash: string | null = null;
    if (txHash) {
      finalTxHash = txHash;
    }

    const decision: Decision = {
      proposalId: proposal.id,
      onchainId: proposal.onchainId,
      finalTxHash: finalTxHash,
      resultHash: onchain.resultHash,
      counts: [...onchain.counts],
      ranking: plan.ranking,
      selected: plan.selected,
      skipped: plan.skipped,
      totalPoints: plan.totalPoints,
      capacity: plan.capacity,
      createdAt: new Date().toISOString(),
    };
    proposal.decision = decision;
    proposal.finalTxHash = finalTxHash;
  }
}

// =====================================================================
// The fake API
// =====================================================================

// In mock mode no email is sent: every new account gets this code (the verify page shows it).
export const MOCK_CODE = '123456';

export function createMockApi(): Api {
  return {
    async getConfig(): Promise<AppConfig> {
      await pause();
      return { chainId: 31337, rpcUrl: 'mock://chain', contractAddress: MOCK_CONTRACT_ADDRESS, devWalletEnabled: true };
    },

    // ---- Account ----

    async signup({ name, email, password }) {
      await pause();
      const db = getDb();

      if (!isValidEmail(email)) {
        fail(400, 'VALIDATION_ERROR', INVALID_EMAIL_MESSAGE);
      }

      const emailIsTaken = db.users.some((user) => user.email.toLowerCase() === email.toLowerCase());
      if (emailIsTaken) {
        fail(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      }
      if (password.length < 8) {
        fail(400, 'VALIDATION_ERROR', 'The password must have at least 8 characters.');
      }

      const user: DbUser = {
        id: uuid(),
        name: name,
        email: email,
        password: password,
        walletAddress: null,
        canCreateProjects: true,
        pendingCode: MOCK_CODE,
      };
      db.users.push(user);
      saveDb();
      return { verificationRequired: true as const, email: email };
    },

    async verifyEmail({ email, code }) {
      await pause();
      const user = getDb().users.find((candidate) => candidate.email.toLowerCase() === email.toLowerCase());
      if (!user || !user.pendingCode || user.pendingCode !== code) {
        fail(400, 'INVALID_CODE', 'That code is not correct or has expired. Ask for a new code.');
      }
      delete user.pendingCode;
      saveDb();
      return { token: `mock-${user.id}`, user: { id: user.id, name: user.name, email: user.email } };
    },

    async resendCode() {
      await pause();
    },

    async login({ email, password }) {
      await pause();
      const user = getDb().users.find(
        (candidate) => candidate.email.toLowerCase() === email.toLowerCase() && candidate.password === password,
      );
      if (!user) {
        fail(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.');
      }
      if (user.pendingCode) {
        fail(403, 'EMAIL_NOT_VERIFIED', 'Your email address is not confirmed yet. Enter the code we emailed you.');
      }
      return { token: `mock-${user.id}`, user: { id: user.id, name: user.name, email: user.email } };
    },

    async me() {
      await pause();
      const user = currentUser();
      const db = getDb();

      const projects = db.members
        .filter((member) => member.userId === user.id)
        .map((member) => {
          const project = db.projects.find((candidate) => candidate.id === member.projectId)!;
          return { id: member.projectId, name: project.name, role: member.role };
        });

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        walletAddress: user.walletAddress,
        canCreateProjects: user.canCreateProjects,
        projects: projects,
      };
    },

    async walletNonce() {
      await pause();
      const user = currentUser();
      const nonce = uuid().replace(/-/g, '');
      return { nonce: nonce, message: `SprintBallot wallet link\nUser: ${user.id}\nNonce: ${nonce}` };
    },

    async linkWallet({ address, signature }) {
      await pause();
      const user = currentUser();

      // The mock wallet makes fake signatures ("mock-sig-..."). Real-looking signatures are checked.
      const looksReal = signature.length > 20 && !signature.startsWith('mock-sig');
      if (looksReal) {
        try {
          verifyMessage('x', signature);
        } catch {
          fail(400, 'BAD_SIGNATURE', 'The signature is not valid.');
        }
      }

      user.walletAddress = getAddress(address);
      saveDb();
    },

    // ---- Invitations ----

    async invitationInfo(token) {
      await pause();
      const db = getDb();

      const invitation = db.invitations.find((candidate) => candidate.token === token);
      if (!invitation) {
        fail(404, 'NOT_FOUND', 'This invitation link is not valid.');
      }
      if (invitation.used || new Date(invitation.expiresAt) < new Date()) {
        fail(410, 'INVITATION_EXPIRED', 'This invitation has expired or was already used.');
      }

      const project = db.projects.find((candidate) => candidate.id === invitation.projectId)!;
      const existingAccount = db.users.some((user) => user.email.toLowerCase() === invitation.email.toLowerCase());
      return {
        valid: true,
        name: invitation.name,
        email: invitation.email,
        projectName: project.name,
        expiresAt: invitation.expiresAt,
        existingAccount: existingAccount,
      };
    },

    async acceptInvitation(token, password) {
      await pause();
      const db = getDb();

      const invitation = db.invitations.find((candidate) => candidate.token === token);
      if (!invitation) {
        fail(404, 'NOT_FOUND', 'This invitation link is not valid.');
      }
      if (invitation.used || new Date(invitation.expiresAt) < new Date()) {
        fail(410, 'INVITATION_EXPIRED', 'This invitation has expired or was already used.');
      }
      if (password.length < 8) {
        fail(400, 'VALIDATION_ERROR', 'The password must have at least 8 characters.');
      }

      const existingUser = db.users.find((user) => user.email.toLowerCase() === invitation.email.toLowerCase());

      // The person already has an account (another project): no new password, the existing one must be typed.
      if (existingUser) {
        if (existingUser.password !== password) {
          fail(401, 'INVALID_CREDENTIALS', 'That is not the password of your existing SprintBallot account.');
        }

        const alreadyMember = db.members.some(
          (member) => member.projectId === invitation.projectId && member.userId === existingUser.id,
        );
        if (alreadyMember) {
          fail(409, 'ALREADY_MEMBER', 'You are already a member of this project.');
        }

        db.members.push({ projectId: invitation.projectId, userId: existingUser.id, role: 'TEAM_MEMBER' });
        invitation.used = true;
        saveDb();
        return {
          token: `mock-${existingUser.id}`,
          user: { id: existingUser.id, name: existingUser.name, email: existingUser.email },
        };
      }

      // A new person: create the account (a team member, who cannot create projects).
      const newUser: DbUser = {
        id: uuid(),
        name: invitation.name,
        email: invitation.email,
        password: password,
        walletAddress: null,
        canCreateProjects: false,
      };
      db.users.push(newUser);
      db.members.push({ projectId: invitation.projectId, userId: newUser.id, role: 'TEAM_MEMBER' });
      invitation.used = true;
      saveDb();
      return { token: `mock-${newUser.id}`, user: { id: newUser.id, name: newUser.name, email: newUser.email } };
    },

    async createInvitation(projectId, { name, email }) {
      await pause();
      requirePm(projectId);
      if (!isValidEmail(email)) {
        fail(400, 'VALIDATION_ERROR', INVALID_EMAIL_MESSAGE);
      }
      const db = getDb();

      const token = uuid().replace(/-/g, '') + uuid().replace(/-/g, '');
      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(); // valid for 72 hours
      const invitation = {
        token: token,
        id: uuid(),
        projectId: projectId,
        name: name,
        email: email,
        expiresAt: expiresAt,
        used: false,
      };
      db.invitations.push(invitation);

      const inviteUrl = `${window.location.origin}/accept-invite?token=${token}`;
      db.mailbox.push({ to: email, url: inviteUrl });
      saveDb();

      const existingAccount = db.users.some((user) => user.email.toLowerCase() === email.toLowerCase());
      return { id: invitation.id, email: email, expiresAt: expiresAt, inviteUrl: inviteUrl, existingAccount: existingAccount, emailSent: false };
    },

    // The invitations that were sent and not accepted yet, newest first (Project Manager only).
    async listInvitations(projectId) {
      await pause();
      requirePm(projectId);

      const pending = getDb().invitations.filter((invitation) => invitation.projectId === projectId && !invitation.used);
      const newestFirst = [...pending].reverse();

      return newestFirst.map((invitation) => {
        // The mock does not keep the time the invitation was sent, so it is worked out from the 72-hour expiry.
        const expiresAtMs = new Date(invitation.expiresAt).getTime();
        const sentAtMs = expiresAtMs - 72 * 60 * 60 * 1000;
        return {
          id: invitation.id,
          name: invitation.name,
          email: invitation.email,
          sentAt: new Date(sentAtMs).toISOString(),
          expiresAt: invitation.expiresAt,
          expired: expiresAtMs <= Date.now(),
        };
      });
    },

    // Cancels a pending invitation: it is deleted, so its link no longer works.
    async cancelInvitation(projectId, invitationId) {
      await pause();
      requirePm(projectId);
      const db = getDb();

      const isPending = db.invitations.some(
        (invitation) => invitation.id === invitationId && invitation.projectId === projectId && !invitation.used,
      );
      if (!isPending) {
        fail(404, 'NOT_FOUND', 'That invitation was not found. It may already have been accepted or cancelled.');
      }

      db.invitations = db.invitations.filter((invitation) => invitation.id !== invitationId);
      saveDb();
    },

    // ---- Projects ----

    async listProjects() {
      await pause();
      const user = currentUser();
      const db = getDb();

      return db.members
        .filter((member) => member.userId === user.id)
        .map((member) => {
          const project = db.projects.find((candidate) => candidate.id === member.projectId)!;
          const memberCount = db.members.filter((other) => other.projectId === project.id).length;
          const hasChainProposals = db.proposals.some(
            (proposal) => proposal.projectId === project.id && proposal.status !== 'DRAFT_DB',
          );
          return { ...project, memberCount: memberCount, hasChainProposals: hasChainProposals };
        });
    },

    async deleteProject(projectId) {
      await pause();
      requirePm(projectId);
      const db = getDb();

      // A project with a proposal on the blockchain cannot be deleted.
      const hasChainProposal = db.proposals.some(
        (proposal) => proposal.projectId === projectId && proposal.status !== 'DRAFT_DB',
      );
      if (hasChainProposal) {
        fail(
          409,
          'PROJECT_ON_CHAIN',
          'This project has a proposal on the blockchain, so it cannot be deleted. Records on the blockchain cannot be removed.',
        );
      }

      // Remove the project and everything that belongs to it.
      db.proposals = db.proposals.filter((proposal) => proposal.projectId !== projectId);
      db.items = db.items.filter((item) => item.projectId !== projectId);
      db.sprints = db.sprints.filter((sprint) => sprint.projectId !== projectId);
      db.invitations = db.invitations.filter((invitation) => invitation.projectId !== projectId);
      db.members = db.members.filter((member) => member.projectId !== projectId);
      db.projects = db.projects.filter((project) => project.id !== projectId);
      saveDb();
    },

    async createProject({ name, description }) {
      await pause();
      const user = currentUser();
      if (!user.canCreateProjects) {
        fail(403, 'FORBIDDEN', 'Only a Project Manager account can create projects. Ask your Project Manager to add you to one.');
      }
      const db = getDb();

      let projectDescription = '';
      if (description !== undefined) {
        projectDescription = description;
      }

      const project = {
        id: uuid(),
        name: name,
        description: projectDescription,
        createdAt: new Date().toISOString(),
      };
      db.projects.push(project);
      db.members.push({ projectId: project.id, userId: user.id, role: 'PROJECT_MANAGER' });
      saveDb();
      return { ...project, memberCount: 1 };
    },

    async getProject(projectId) {
      await pause();
      roleIn(projectId);
      const db = getDb();

      const project = db.projects.find((candidate) => candidate.id === projectId)!;
      const memberCount = db.members.filter((member) => member.projectId === projectId).length;
      return { ...project, memberCount: memberCount };
    },

    async listMembers(projectId): Promise<Member[]> {
      await pause();
      roleIn(projectId);
      const db = getDb();

      return db.members
        .filter((member) => member.projectId === projectId)
        .map((member) => {
          const user = db.users.find((candidate) => candidate.id === member.userId)!;
          return { userId: user.id, name: user.name, email: user.email, role: member.role, walletAddress: user.walletAddress };
        });
    },

    // ---- Backlog items ----

    async listItems(projectId) {
      await pause();
      roleIn(projectId);
      return getDb()
        .items.filter((item) => item.projectId === projectId)
        .map((item) => ({ ...item }));
    },

    async createItem(projectId, { title, description, storyPoints }) {
      await pause();
      requirePm(projectId);

      if (!isValidStoryPoints(storyPoints)) {
        fail(400, 'VALIDATION_ERROR', 'Story points must be a whole number from 1 to 100.');
      }

      let itemDescription = '';
      if (description !== undefined) {
        itemDescription = description;
      }

      const item: Item = {
        id: uuid(),
        projectId: projectId,
        title: title,
        description: itemDescription,
        storyPoints: storyPoints,
        dependsOn: [],
        createdAt: new Date().toISOString(),
      };
      getDb().items.push(item);
      saveDb();
      return { ...item };
    },

    async updateItem(itemId, input) {
      await pause();
      const item = findItem(itemId);
      requirePm(item.projectId);

      if (input.storyPoints !== undefined && !isValidStoryPoints(input.storyPoints)) {
        fail(400, 'VALIDATION_ERROR', 'Story points must be a whole number from 1 to 100.');
      }

      Object.assign(item, input); // copies the changed fields onto the item
      saveDb();
      return { ...item };
    },

    async deleteItem(itemId) {
      await pause();
      const item = findItem(itemId);
      requirePm(item.projectId);
      const db = getDb();

      // An item that is part of a proposal on the chain cannot be deleted.
      const usedOnChain = db.proposals.some(
        (proposal) => proposal.status !== 'DRAFT_DB' && proposal.itemIds.includes(itemId),
      );
      if (usedOnChain) {
        fail(409, 'ITEM_IN_USE', 'This item is used by a proposal that is already on the chain, so it cannot be deleted.');
      }

      db.items = db.items.filter((candidate) => candidate.id !== itemId);

      // Other items no longer depend on the deleted item.
      for (const other of db.items) {
        other.dependsOn = other.dependsOn.filter((dependencyId) => dependencyId !== itemId);
      }
      saveDb();
    },

    async setDependencies(itemId, dependsOn) {
      await pause();
      const item = findItem(itemId);
      requirePm(item.projectId);
      const items = getDb().items;

      for (const dependencyId of dependsOn) {
        const dependency = items.find((candidate) => candidate.id === dependencyId);
        if (!dependency || dependency.projectId !== item.projectId) {
          fail(400, 'INVALID_DEPENDENCY', 'A dependency must be an item of the same project.');
        }
        if (dependencyId === itemId) {
          fail(400, 'INVALID_DEPENDENCY', 'An item cannot depend on itself.');
        }
        // A loop: the dependency already depends (directly or indirectly) on this item.
        if (canReach(items, dependencyId, itemId)) {
          fail(400, 'CIRCULAR_DEPENDENCY', `This would create a loop: "${dependency.title}" already depends on "${item.title}".`);
        }
      }

      item.dependsOn = [...dependsOn];
      saveDb();
      return { ...item };
    },

    // ---- Sprints ----

    async listSprints(projectId) {
      await pause();
      roleIn(projectId);
      return getDb()
        .sprints.filter((sprint) => sprint.projectId === projectId)
        .map((sprint) => ({ ...sprint }));
    },

    async createSprint(projectId, { name, capacity }) {
      await pause();
      requirePm(projectId);

      if (!Number.isInteger(capacity) || capacity < 1) {
        fail(400, 'VALIDATION_ERROR', 'Capacity must be a whole number of at least 1.');
      }

      const sprint = { id: uuid(), projectId: projectId, name: name, capacity: capacity };
      getDb().sprints.push(sprint);
      saveDb();
      return { ...sprint };
    },

    async updateSprint(sprintId, input) {
      await pause();
      const sprint = findSprint(sprintId);
      requirePm(sprint.projectId);

      Object.assign(sprint, input);
      saveDb();
      return { ...sprint };
    },

    // ---- Proposals ----

    async listProposals(projectId) {
      await pause();
      roleIn(projectId);

      const proposals = getDb()
        .proposals.filter((proposal) => proposal.projectId === projectId)
        .map(proposalJson);
      return proposals.reverse(); // newest first
    },

    async createProposal(projectId, input) {
      await pause();
      requirePm(projectId);
      const db = getDb();

      if (input.itemIds.length < 2 || input.itemIds.length > 32) {
        fail(400, 'VALIDATION_ERROR', 'Choose between 2 and 32 backlog items.');
      }
      if (input.maxSelections < 1 || input.maxSelections > input.itemIds.length) {
        fail(400, 'VALIDATION_ERROR', 'The number of choices must be between 1 and the number of items.');
      }
      if (isoToUnix(input.endTime) <= isoToUnix(input.startTime)) {
        fail(400, 'VALIDATION_ERROR', 'The end time must be after the start time.');
      }

      // The voters: every member who has a wallet, but one voter per wallet (like the real back end),
      // because the contract refuses the same address twice.
      const walletsSeen = new Set<string>();
      const voterIds: string[] = [];
      for (const member of db.members) {
        if (member.projectId !== projectId) {
          continue;
        }
        const user = db.users.find((candidate) => candidate.id === member.userId);
        if (!user || !user.walletAddress) {
          continue;
        }
        const wallet = user.walletAddress.toLowerCase();
        if (walletsSeen.has(wallet)) {
          continue;
        }
        walletsSeen.add(wallet);
        voterIds.push(user.id);
      }

      if (voterIds.length === 0) {
        fail(400, 'NO_ELIGIBLE_VOTERS', 'Nobody in this project has linked a wallet yet, so nobody can vote.');
      }
      if (input.quorum > voterIds.length) {
        fail(400, 'VALIDATION_ERROR', `The quorum cannot be larger than the number of voters (${voterIds.length}).`);
      }

      const proposal: DbProposal = {
        id: uuid(),
        projectId: projectId,
        title: input.title,
        sprintId: input.sprintId,
        itemIds: input.itemIds,
        maxSelections: input.maxSelections,
        quorum: input.quorum,
        startTime: input.startTime,
        endTime: input.endTime,
        onchainId: null,
        createTxHash: null,
        finalTxHash: null,
        status: 'DRAFT_DB',
        voterIds: voterIds,
        createdAt: new Date().toISOString(),
        decision: null,
      };
      db.proposals.push(proposal);
      saveDb();
      return proposalJson(proposal);
    },

    async getProposal(proposalId) {
      await pause();
      return proposalJson(findProposal(proposalId));
    },

    async syncProposal(proposalId, txHash) {
      await pause();
      const proposal = findProposal(proposalId);
      syncFromChain(proposal, txHash);
      saveDb();
      return proposalJson(proposal);
    },

    async getDecision(proposalId) {
      await pause();
      const proposal = findProposal(proposalId);
      if (!proposal.decision) {
        fail(404, 'NOT_FOUND', 'This proposal has no decision yet.');
      }
      return proposal.decision;
    },

    async getHistory(projectId): Promise<HistoryEntry[]> {
      await pause();
      roleIn(projectId);

      const entries = getDb()
        .proposals.filter((proposal) => proposal.projectId === projectId && proposal.decision)
        .map((proposal) => proposalJson(proposal) as HistoryEntry);

      // The newest decision first.
      entries.sort((first, second) => second.decision.createdAt.localeCompare(first.decision.createdAt));
      return entries;
    },
  };
}

// Helpers for the tests and the mock wallet: dates as chain seconds, and back.
export function toChainSeconds(iso: string): number {
  return isoToUnix(iso);
}

export function fromChainSeconds(seconds: number): string {
  return unixToIso(seconds);
}
