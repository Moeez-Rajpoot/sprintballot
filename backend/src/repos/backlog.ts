// Database access for backlog items, their dependencies and sprints.
import { Db, query } from '../db';

// What the API sends to the web site for one backlog item.
export interface ItemJson {
  id: string;
  projectId: string;
  title: string;
  description: string;
  storyPoints: number;
  dependsOn: string[]; // ids of the items that must be done first
  createdAt: string;
}

// Turns one database row into the shape the API sends.
function toItem(row: any, dependsOn: string[]): ItemJson {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    storyPoints: row.story_points,
    dependsOn: dependsOn,
    createdAt: row.created_at.toISOString(),
  };
}

// For the given items, finds which other items each one depends on.
// Returns a map: item id -> list of ids it depends on (in the order those items were created).
async function loadDependsOn(itemIds: string[], db?: Db): Promise<Map<string, string[]>> {
  const dependsOnByItem = new Map<string, string[]>();
  if (itemIds.length === 0) {
    return dependsOnByItem;
  }

  const rows = await query(
    `SELECT d.item_id, d.depends_on_id FROM item_dependencies d
     JOIN backlog_items dep ON dep.id = d.depends_on_id
     WHERE d.item_id = ANY($1::uuid[]) ORDER BY dep.created_at, dep.id`,
    [itemIds],
    db,
  );

  for (const row of rows) {
    let list = dependsOnByItem.get(row.item_id);
    if (!list) {
      list = [];
      dependsOnByItem.set(row.item_id, list);
    }
    list.push(row.depends_on_id);
  }
  return dependsOnByItem;
}

// All items of a project, oldest first.
export async function listItems(projectId: string, db?: Db): Promise<ItemJson[]> {
  const rows = await query('SELECT * FROM backlog_items WHERE project_id = $1 ORDER BY created_at, id', [projectId], db);

  const itemIds = rows.map((row) => row.id);
  const dependsOnByItem = await loadDependsOn(itemIds, db);

  return rows.map((row) => {
    const dependsOn = dependsOnByItem.get(row.id) || [];
    return toItem(row, dependsOn);
  });
}

// One item, or null if there is none with this id.
export async function getItem(itemId: string, db?: Db): Promise<ItemJson | null> {
  const rows = await query('SELECT * FROM backlog_items WHERE id = $1', [itemId], db);
  if (rows.length === 0) {
    return null;
  }

  const dependsOnByItem = await loadDependsOn([itemId], db);
  const dependsOn = dependsOnByItem.get(itemId) || [];
  return toItem(rows[0], dependsOn);
}

export async function createItem(
  projectId: string,
  data: { title: string; description: string; storyPoints: number },
  db?: Db,
): Promise<ItemJson> {
  const rows = await query(
    'INSERT INTO backlog_items (project_id, title, description, story_points) VALUES ($1, $2, $3, $4) RETURNING *',
    [projectId, data.title, data.description, data.storyPoints],
    db,
  );
  return toItem(rows[0], []); // a new item depends on nothing yet
}

// Changes only the fields that are given. A field left out (undefined) keeps its old value:
// SQL COALESCE(new, old) uses the new value unless it is NULL.
export async function updateItem(
  itemId: string,
  data: { title?: string; description?: string; storyPoints?: number },
): Promise<void> {
  const title = data.title === undefined ? null : data.title;
  const description = data.description === undefined ? null : data.description;
  const storyPoints = data.storyPoints === undefined ? null : data.storyPoints;

  await query(
    `UPDATE backlog_items SET title = COALESCE($2, title), description = COALESCE($3, description),
     story_points = COALESCE($4, story_points) WHERE id = $1`,
    [itemId, title, description, storyPoints],
  );
}

export async function deleteItem(itemId: string, db?: Db): Promise<void> {
  await query('DELETE FROM backlog_items WHERE id = $1', [itemId], db);
}

// Replaces the whole list of items that `itemId` depends on.
export async function replaceDependencies(itemId: string, dependsOn: string[], db?: Db): Promise<void> {
  await query('DELETE FROM item_dependencies WHERE item_id = $1', [itemId], db);
  for (const dependencyId of dependsOn) {
    await query('INSERT INTO item_dependencies (item_id, depends_on_id) VALUES ($1, $2)', [itemId, dependencyId], db);
  }
}

// The proposals (id and status) that use this item as a candidate.
export async function proposalsUsingItem(itemId: string, db?: Db): Promise<{ id: string; status: string }[]> {
  return query(
    `SELECT p.id, p.status FROM proposal_candidates c JOIN proposals p ON p.id = c.proposal_id
     WHERE c.item_id = $1`,
    [itemId],
    db,
  );
}

// =====================================================================
// Sprints
// =====================================================================

export interface SprintJson {
  id: string;
  projectId: string;
  name: string;
  capacity: number; // story points the team can do in this sprint
}

function toSprint(row: any): SprintJson {
  return { id: row.id, projectId: row.project_id, name: row.name, capacity: row.capacity };
}

// All sprints of a project, oldest first.
export async function listSprints(projectId: string): Promise<SprintJson[]> {
  const rows = await query('SELECT * FROM sprints WHERE project_id = $1 ORDER BY created_at, id', [projectId]);
  return rows.map(toSprint);
}

// One sprint, or null if there is none with this id.
export async function getSprint(sprintId: string): Promise<SprintJson | null> {
  const rows = await query('SELECT * FROM sprints WHERE id = $1', [sprintId]);
  if (rows.length === 0) {
    return null;
  }
  return toSprint(rows[0]);
}

export async function createSprint(projectId: string, data: { name: string; capacity: number }): Promise<SprintJson> {
  const rows = await query('INSERT INTO sprints (project_id, name, capacity) VALUES ($1, $2, $3) RETURNING *', [
    projectId,
    data.name,
    data.capacity,
  ]);
  return toSprint(rows[0]);
}

// Changes only the fields that are given (see updateItem for how COALESCE works).
export async function updateSprint(sprintId: string, data: { name?: string; capacity?: number }): Promise<void> {
  const name = data.name === undefined ? null : data.name;
  const capacity = data.capacity === undefined ? null : data.capacity;

  await query('UPDATE sprints SET name = COALESCE($2, name), capacity = COALESCE($3, capacity) WHERE id = $1', [
    sprintId,
    name,
    capacity,
  ]);
}
