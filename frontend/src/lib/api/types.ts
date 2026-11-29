// The list of things the front end asks the back end to do.
// There is one real implementation (http.ts) and one in-browser fake (mock/mockApi.ts).
import type {
  AppConfig, AuthResult, SignupResult, Decision, HistoryEntry, Invitation, InvitationInfo, Item, Member, NewProposal,
  PendingInvitation, Project, Proposal, Sprint, User, WalletNonce,
} from '../types';

export interface Api {
  getConfig(): Promise<AppConfig>;

  signup(input: { name: string; email: string; password: string }): Promise<SignupResult>; // emails a 6-digit code
  verifyEmail(input: { email: string; code: string }): Promise<AuthResult>; // the right code activates the account and logs in
  resendCode(input: { email: string }): Promise<void>;
  login(input: { email: string; password: string }): Promise<AuthResult>;
  me(): Promise<User>;
  walletNonce(): Promise<WalletNonce>;
  linkWallet(input: { address: string; signature: string }): Promise<void>;

  invitationInfo(token: string): Promise<InvitationInfo>;
  acceptInvitation(token: string, password: string): Promise<AuthResult>;
  createInvitation(projectId: string, input: { name: string; email: string }): Promise<Invitation>;
  listInvitations(projectId: string): Promise<PendingInvitation[]>; // sent, not accepted yet (Project Manager only)
  cancelInvitation(projectId: string, invitationId: string): Promise<void>; // the link stops working (Project Manager only)

  listProjects(): Promise<Project[]>;
  deleteProject(projectId: string): Promise<void>;
  createProject(input: { name: string; description?: string }): Promise<Project>;
  getProject(projectId: string): Promise<Project>;
  listMembers(projectId: string): Promise<Member[]>;

  listItems(projectId: string): Promise<Item[]>;
  createItem(projectId: string, input: { title: string; description?: string; storyPoints: number }): Promise<Item>;
  updateItem(itemId: string, input: { title?: string; description?: string; storyPoints?: number }): Promise<Item>;
  deleteItem(itemId: string): Promise<void>;
  setDependencies(itemId: string, dependsOn: string[]): Promise<Item>;

  listSprints(projectId: string): Promise<Sprint[]>;
  createSprint(projectId: string, input: { name: string; capacity: number }): Promise<Sprint>;
  updateSprint(sprintId: string, input: { name?: string; capacity?: number }): Promise<Sprint>;

  listProposals(projectId: string): Promise<Proposal[]>;
  createProposal(projectId: string, input: NewProposal): Promise<Proposal>;
  getProposal(proposalId: string): Promise<Proposal>;
  syncProposal(proposalId: string, txHash?: string): Promise<Proposal>;
  getDecision(proposalId: string): Promise<Decision>;
  getHistory(projectId: string): Promise<HistoryEntry[]>;
}
