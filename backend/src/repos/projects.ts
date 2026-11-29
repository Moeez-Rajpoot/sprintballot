// Database access for projects and for who belongs to them.
import { Db, query } from '../db';

export type Role = 'PROJECT_MANAGER' | 'TEAM_MEMBER';

export interface ProjectJson {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

function toProject(row: any): ProjectJson {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createProject(data: { name: string; description: string }, db?: Db): Promise<ProjectJson> {
  const rows = await query(
    'INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING *',
    [data.name, data.description],
    db,
  );
  return toProject(rows[0]);
}

export async function addMember(projectId: string, userId: string, role: Role, db?: Db): Promise<void> {
  await query(
    'INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, $3)',
    [projectId, userId, role],
    db,
  );
}

// The role of a user in a project, or null if the user is not a member.
export async function getRole(projectId: string, userId: string): Promise<Role | null> {
  const rows = await query<{ role: Role }>(
    'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  if (rows.length === 0) {
    return null;
  }
  return rows[0].role;
}

// A project with the number of its members, or null if there is no such project.
export async function getProjectWithCount(projectId: string): Promise<(ProjectJson & { memberCount: number }) | null> {
  const rows = await query(
    `SELECT p.*, (SELECT count(*) FROM project_members m WHERE m.project_id = p.id)::int AS member_count
     FROM projects p WHERE p.id = $1`,
    [projectId],
  );
  if (rows.length === 0) {
    return null;
  }
  return { ...toProject(rows[0]), memberCount: rows[0].member_count };
}

// A proposal that is more than a database draft has been put on the blockchain (or was once linked to it).
const IS_ON_CHAIN = "pr.status <> 'DRAFT_DB'";

export interface ProjectListItem {
  id: string;
  name: string;
  role: Role;
  hasChainProposals: boolean; // true: the project has a proposal on the blockchain, so it cannot be deleted
}

// The projects a user belongs to, oldest first, with the user's role in each.
export async function listProjectsForUser(userId: string): Promise<ProjectListItem[]> {
  const rows = await query(
    `SELECT p.id, p.name, m.role,
            EXISTS (SELECT 1 FROM proposals pr WHERE pr.project_id = p.id AND ${IS_ON_CHAIN}) AS has_chain_proposals
     FROM project_members m
     JOIN projects p ON p.id = m.project_id
     WHERE m.user_id = $1 ORDER BY p.created_at, p.id`,
    [userId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: row.role,
    hasChainProposals: row.has_chain_proposals,
  }));
}

// Removes a project and everything that belongs to it.
//  1. First the draft proposals (with their candidates, voters and decision).
//  2. If any proposal is left, it is on the blockchain: stop and return false (the caller must roll back).
//  3. Otherwise delete the project. The database then removes its members, invitations,
//     backlog items, dependencies and sprints by itself ("ON DELETE CASCADE").
// Call this inside a transaction.
export async function deleteProject(projectId: string, db: Db): Promise<boolean> {
  await query("DELETE FROM proposals WHERE project_id = $1 AND status = 'DRAFT_DB'", [projectId], db);

  const remaining = await query('SELECT 1 FROM proposals WHERE project_id = $1 LIMIT 1', [projectId], db);
  if (remaining.length > 0) {
    return false;
  }

  await query('DELETE FROM projects WHERE id = $1', [projectId], db);
  return true;
}

export interface MemberJson {
  userId: string;
  name: string;
  email: string;
  role: Role;
  walletAddress: string | null;
}

// The members of a project: the Project Manager first, then the others in the order they joined.
export async function listMembers(projectId: string): Promise<MemberJson[]> {
  const rows = await query(
    `SELECT u.id, u.name, u.email, m.role, u.wallet_address
     FROM project_members m JOIN users u ON u.id = m.user_id
     WHERE m.project_id = $1
     ORDER BY (m.role = 'PROJECT_MANAGER') DESC, m.created_at, u.id`,
    [projectId],
  );

  return rows.map((row) => ({
    userId: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    walletAddress: row.wallet_address,
  }));
}

// The people who can vote on a new proposal: every member (the Project Manager too) who has linked a wallet.
// The contract counts one ballot per wallet address and refuses a list with the same address twice.
// So when several members share one wallet, only the member who joined the project first is on the list.
export async function listEligibleVoters(
  projectId: string,
  db?: Db,
): Promise<{ userId: string; name: string; walletAddress: string }[]> {
  const rows = await query(
    `SELECT id, name, wallet_address FROM (
       SELECT DISTINCT ON (lower(u.wallet_address)) u.id, u.name, u.wallet_address, m.created_at
       FROM project_members m JOIN users u ON u.id = m.user_id
       WHERE m.project_id = $1 AND u.wallet_address IS NOT NULL
       ORDER BY lower(u.wallet_address), m.created_at, u.id
     ) first_per_wallet
     ORDER BY created_at, id`,
    [projectId],
    db,
  );

  return rows.map((row) => ({
    userId: row.id,
    name: row.name,
    walletAddress: row.wallet_address,
  }));
}
