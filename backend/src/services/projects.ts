// Projects and their members.
import { z } from 'zod';
import { withTransaction } from '../db';
import { conflict, forbidden, notFound } from '../errors';
import { parse, text } from '../lib/validate';
import * as projects from '../repos/projects';
import * as users from '../repos/users';
import { requireManager, requireMember } from './access';

// What a "create project" request must look like.
const createSchema = z.object({ name: text(120), description: z.string().trim().max(2000).optional() });

// Creates a project. The person who creates it becomes its Project Manager.
export async function createProject(userId: string, body: unknown) {
  const data = parse(createSchema, body);

  // Only a manager account starts projects. A team member who could would become a
  // Project Manager and could invite people.
  const user = await users.findUserById(userId);
  if (!user || !user.can_create_projects) {
    throw forbidden('Only a Project Manager account can create projects. Ask your Project Manager to add you to one.');
  }

  let description = '';
  if (data.description !== undefined) {
    description = data.description;
  }

  // The project and its first member are saved together, or not at all.
  return withTransaction(async (db) => {
    const project = await projects.createProject({ name: data.name, description: description }, db);
    await projects.addMember(project.id, userId, 'PROJECT_MANAGER', db);
    return { ...project, memberCount: 1, role: 'PROJECT_MANAGER' as const };
  });
}

// The projects the user belongs to.
export function listProjects(userId: string) {
  return projects.listProjectsForUser(userId);
}

// One project, only for its members.
export async function getProject(userId: string, projectId: string) {
  const role = await requireMember(userId, projectId);
  const project = await projects.getProjectWithCount(projectId);
  if (!project) {
    throw notFound();
  }
  return { ...project, role: role };
}

// The members of a project, only for its members.
export async function listMembers(userId: string, projectId: string) {
  await requireMember(userId, projectId);
  return projects.listMembers(projectId);
}

// Deletes a project. Only the Project Manager may do it, and only while no proposal of the
// project is on the blockchain. Everything that belongs to the project is removed from the database,
// but records on the blockchain cannot be removed.
export async function deleteProject(userId: string, projectId: string) {
  await requireManager(userId, projectId);

  await withTransaction(async (db) => {
    const wasDeleted = await projects.deleteProject(projectId, db);
    if (!wasDeleted) {
      // Throwing rolls everything back, so a refused delete also keeps the draft proposals.
      throw conflict(
        'PROJECT_ON_CHAIN',
        'This project has a proposal on the blockchain, so it cannot be deleted. Records on the blockchain cannot be removed.',
      );
    }
  });
}
