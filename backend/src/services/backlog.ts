// Backlog items, their dependencies and sprints.
import { z } from 'zod';
import { withTransaction } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { validateDependencies } from '../lib/logic';
import { parse, text, uuidSchema } from '../lib/validate';
import * as backlog from '../repos/backlog';
import * as proposals from '../repos/proposals';
import { requireManager, requireMember } from './access';

// ---- What the requests must look like ----

const storyPoints = z.number().int('must be a whole number').min(1).max(100);

const createItemSchema = z.object({
  title: text(200),
  description: z.string().trim().max(4000).optional(),
  storyPoints: storyPoints,
});

// When changing an item, every field is optional, but at least one must be given.
const updateItemSchema = z
  .object({
    title: text(200).optional(),
    description: z.string().trim().max(4000).optional(),
    storyPoints: storyPoints.optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, 'nothing to change');

const dependenciesSchema = z.object({ dependsOn: z.array(uuidSchema).max(100) });

const capacity = z.number().int('must be a whole number').min(1).max(10000);

const createSprintSchema = z.object({ name: text(100), capacity: capacity });

const updateSprintSchema = z
  .object({ name: text(100).optional(), capacity: capacity.optional() })
  .refine((fields) => Object.keys(fields).length > 0, 'nothing to change');

// ---- Items ----

// Loads an item and checks that the caller may work with it.
// The caller must belong to the item's project (otherwise 404). If `needManager` is true
// they must be the Project Manager too (otherwise 403).
async function loadItemForCaller(userId: string, itemId: string, needManager: boolean) {
  const item = await backlog.getItem(itemId);
  if (!item) {
    throw notFound();
  }

  if (needManager) {
    await requireManager(userId, item.projectId);
  } else {
    await requireMember(userId, item.projectId);
  }
  return item;
}

export async function listItems(userId: string, projectId: string) {
  await requireMember(userId, projectId);
  return backlog.listItems(projectId);
}

export async function createItem(userId: string, projectId: string, body: unknown) {
  await requireManager(userId, projectId);
  const data = parse(createItemSchema, body);

  let description = '';
  if (data.description !== undefined) {
    description = data.description;
  }

  return backlog.createItem(projectId, {
    title: data.title,
    description: description,
    storyPoints: data.storyPoints,
  });
}

export async function updateItem(userId: string, itemId: string, body: unknown) {
  await loadItemForCaller(userId, itemId, true);
  const changes = parse(updateItemSchema, body);
  await backlog.updateItem(itemId, changes);
  return backlog.getItem(itemId);
}

export async function deleteItem(userId: string, itemId: string) {
  await loadItemForCaller(userId, itemId, true);

  // An item that is part of a proposal on the blockchain cannot be deleted.
  const proposalsUsingItem = await backlog.proposalsUsingItem(itemId);
  for (const proposal of proposalsUsingItem) {
    if (proposal.status !== 'DRAFT_DB') {
      throw conflict(
        'ITEM_IN_USE',
        'This item is part of a proposal that is already on the blockchain, so it cannot be deleted.',
      );
    }
  }

  await withTransaction(async (db) => {
    // Proposals that were never sent to the chain are simply dropped together with the item.
    await proposals.deleteDraftsUsingItem(itemId, db);
    await backlog.deleteItem(itemId, db);
  });
}

// Replaces the list of items that this item depends on ("must be done first").
export async function setDependencies(userId: string, itemId: string, body: unknown) {
  const item = await loadItemForCaller(userId, itemId, true);

  // Remove duplicates from the list.
  const requestedIds = parse(dependenciesSchema, body).dependsOn;
  const dependsOn: string[] = [];
  for (const id of requestedIds) {
    if (!dependsOn.includes(id)) {
      dependsOn.push(id);
    }
  }

  if (dependsOn.includes(itemId)) {
    throw badRequest('SELF_DEPENDENCY', 'An item cannot depend on itself.');
  }

  // Every dependency must be an item of the same project.
  const itemsOfProject = await backlog.listItems(item.projectId);
  const idsInProject = itemsOfProject.map((projectItem) => projectItem.id);
  for (const dependencyId of dependsOn) {
    if (!idsInProject.includes(dependencyId)) {
      throw badRequest('INVALID_DEPENDENCY', 'Every dependency must be an item of the same project.');
    }
  }

  // Try the new dependencies on a copy of the project's items and let the logic package
  // check the result (for example: no circle like A needs B and B needs A).
  const itemsWithNewDependencies = itemsOfProject.map((projectItem) => {
    let itemDependsOn = projectItem.dependsOn;
    if (projectItem.id === itemId) {
      itemDependsOn = dependsOn;
    }
    return {
      id: projectItem.id,
      title: projectItem.title,
      storyPoints: projectItem.storyPoints,
      dependsOn: itemDependsOn,
    };
  });
  const issues = validateDependencies(itemsWithNewDependencies);
  if (issues.length > 0) {
    throw badRequest('DEPENDENCY_CYCLE', issues[0].message);
  }

  await backlog.replaceDependencies(itemId, dependsOn);
  return backlog.getItem(itemId);
}

// ---- Sprints ----

export async function listSprints(userId: string, projectId: string) {
  await requireMember(userId, projectId);
  return backlog.listSprints(projectId);
}

export async function createSprint(userId: string, projectId: string, body: unknown) {
  await requireManager(userId, projectId);
  const data = parse(createSprintSchema, body);
  return backlog.createSprint(projectId, data);
}

export async function updateSprint(userId: string, sprintId: string, body: unknown) {
  const sprint = await backlog.getSprint(sprintId);
  if (!sprint) {
    throw notFound();
  }
  await requireManager(userId, sprint.projectId);

  const changes = parse(updateSprintSchema, body);
  await backlog.updateSprint(sprintId, changes);
  return backlog.getSprint(sprintId);
}
