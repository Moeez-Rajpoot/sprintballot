// Who may see and change what. Every project route goes through here.
import { forbidden, notFound } from '../errors';
import { getRole, Role } from '../repos/projects';

// The caller must belong to the project. Returns their role in it.
// Outsiders get "not found" (404), so they cannot even tell that the project exists.
export async function requireMember(userId: string, projectId: string): Promise<Role> {
  const role = await getRole(projectId, userId);
  if (!role) {
    throw notFound();
  }
  return role;
}

// The caller must be the Project Manager of the project.
export async function requireManager(userId: string, projectId: string): Promise<void> {
  const role = await requireMember(userId, projectId);
  if (role !== 'PROJECT_MANAGER') {
    throw forbidden('Only the Project Manager can do that.');
  }
}

// True when a database error means "this value already exists" (PostgreSQL error code 23505).
// Used where two requests could try to create the same thing at the same moment.
export function isUniqueViolation(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    return (err as { code?: unknown }).code === '23505';
  }
  return false;
}
