// Shared API response and domain types for the frontend.
import type { RankedItem, SelectedItem, SkippedItem } from './logicTypes';

export type Role = 'PROJECT_MANAGER' | 'TEAM_MEMBER';

// A project in the list of "my projects", with my role in it.
export interface ProjectRef {
  id: string;
  name: string;
  role: Role;
}

// The logged-in user.
export interface User {
  id: string;
  name: string;
  email: string;
  walletAddress: string | null;
  canCreateProjects: boolean; // only a manager account may start a project; team members cannot
  projects: ProjectRef[];
}

// The answer to signing up or logging in.
// What sign up answers: the account is not active until the emailed code is entered.
export interface SignupResult {
  verificationRequired: true;
  email: string;
}

export interface AuthResult {
  token: string;
  user: { id: string; name: string; email: string };
}

// What the back end tells us about the blockchain.
export interface AppConfig {
  chainId: number;
  rpcUrl: string;
  contractAddress: string | null;
  devWalletEnabled: boolean;
}

export interface Project {
  id: string;
  name: string;
  description?: string | null;
  memberCount?: number;
  createdAt?: string;
  hasChainProposals?: boolean; // true when a proposal of the project is on the blockchain, so it cannot be deleted
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  walletAddress: string | null;
}

export interface Item {
  id: string;
  projectId: string;
  title: string;
  description: string;
  storyPoints: number;
  dependsOn: string[];
  createdAt?: string;
}

export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  capacity: number;
}

// existingAccount: the person already has an account (from another project), so they join with the password they have.
// emailSent: the invitation was sent to the person's real email. Then there is no inviteUrl (only their inbox has the link).
// inviteUrl: present when no email was sent (email is not set up, or sending failed), so the manager can pass the link on.
// emailError: why the email was not sent (only when sending failed).
export interface Invitation {
  id: string;
  email: string;
  expiresAt: string;
  inviteUrl?: string;
  existingAccount?: boolean;
  emailSent?: boolean;
  emailError?: string;
}

// An invitation that was sent but not accepted yet (shown to the Project Manager on the Team page).
// `expired` is true when the 72 hours have passed: the link no longer works and a new invitation must be sent.
export interface PendingInvitation {
  id: string;
  name: string;
  email: string;
  sentAt: string;
  expiresAt: string;
  expired: boolean;
}

export interface InvitationInfo {
  valid: boolean;
  name: string;
  email: string;
  projectName: string;
  expiresAt: string;
  existingAccount?: boolean;
}

// The one-time message a user signs to link a wallet.
export interface WalletNonce {
  nonce: string;
  message: string;
}

// DRAFT_DB means "saved in the database only, not yet on the chain".
export type ProposalStatus = 'DRAFT_DB' | 'DRAFT' | 'OPEN' | 'CLOSED' | 'FINALISED' | 'FAILED';

// One item that people can vote for in a proposal.
export interface Candidate {
  itemId: string;
  position: number;
  itemRef: string;
  title: string;
  storyPoints: number;
  dependsOn: string[];
}

// One person who may vote on a proposal.
export interface ProposalVoter {
  userId: string;
  name: string;
  walletAddress: string;
  hasVoted?: boolean;
}

// The result of a finalised proposal: the sprint that was built from the votes.
export interface Decision {
  proposalId: string;
  onchainId: number | string | null;
  finalTxHash?: string | null;
  resultHash: string;
  counts: number[] | Record<string, number>;
  ranking: RankedItem[];
  selected: SelectedItem[];
  skipped: SkippedItem[];
  totalPoints: number;
  capacity: number;
  createdAt: string;
}

export interface Proposal {
  id: string;
  projectId: string;
  title: string;
  sprintId: string;
  sprintName?: string;
  capacity?: number;
  status: ProposalStatus;
  maxSelections: number;
  quorum: number;
  startTime: string;
  endTime: string;
  onchainId: number | string | null;
  createTxHash?: string | null;
  ballots: number;
  candidates: Candidate[];
  voters: ProposalVoter[];
  counts?: number[] | Record<string, number> | null;
  decision?: Decision | null;
  createdAt?: string;
}

// What the Project Manager sends to create a proposal.
export interface NewProposal {
  title: string;
  sprintId: string;
  itemIds: string[];
  maxSelections: number;
  quorum: number;
  startTime: string;
  endTime: string;
}

// One row of the governance history: a finalised proposal together with its decision.
export type HistoryEntry = Proposal & { decision: Decision };
