// Dependency graph helper: reads item links once so other files can
// ask questions like "what does this item need?" or "is it in a loop?".
import type { BacklogItem } from './types';

export interface Graph {
  items: BacklogItem[]; // the unique items, in the order they were given
  byId: Map<string, BacklogItem>; // find an item by its id
  deps: Map<string, string[]>; // the direct dependencies of each item, without repeats
  reach: Map<string, Set<string>>; // every item you can reach by following dependencies (direct and indirect)
  missing: Map<string, Set<string>>; // dependency ids (direct or deeper) that are not in the item list
}

// If the same id appears twice, the first one wins and the later ones are ignored.
export function uniqueItems(items: BacklogItem[]): BacklogItem[] {
  const idsSeen = new Set<string>();
  const result: BacklogItem[] = [];

  for (const item of items) {
    if (idsSeen.has(item.id)) {
      continue;
    }
    idsSeen.add(item.id);
    result.push(item);
  }
  return result;
}

// Removes repeated ids from a list, keeping the first of each.
function withoutRepeats(ids: string[]): string[] {
  const result: string[] = [];
  for (const id of ids) {
    if (!result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}

export function buildGraph(input: BacklogItem[]): Graph {
  const items = uniqueItems(input);

  // Find items by id.
  const byId = new Map<string, BacklogItem>();
  for (const item of items) {
    byId.set(item.id, item);
  }

  // The direct dependencies of every item.
  const deps = new Map<string, string[]>();
  for (const item of items) {
    const declared = item.dependsOn ?? [];
    deps.set(item.id, withoutRepeats(declared));
  }

  // For every item, follow its dependencies all the way down:
  //   reach   = all the items we can get to
  //   missing = ids we meet that are not in the item list
  const reach = new Map<string, Set<string>>();
  const missing = new Map<string, Set<string>>();

  for (const item of items) {
    const reachable = new Set<string>();
    const notFound = new Set<string>();

    // The ids still to look at. We take them from the end of the list, so we add them
    // in reverse order to follow the order in which the dependencies were declared.
    const toVisit = [...deps.get(item.id)!].reverse();

    while (toVisit.length > 0) {
      const id = toVisit.pop()!;

      if (!byId.has(id)) {
        notFound.add(id);
        continue;
      }
      if (reachable.has(id)) {
        continue; // already looked at
      }

      reachable.add(id);
      const nextIds = [...deps.get(id)!].reverse();
      toVisit.push(...nextIds);
    }

    reach.set(item.id, reachable);
    missing.set(item.id, notFound);
  }

  return { items, byId, deps, reach, missing };
}

// An item is "in a loop" when following its dependencies leads back to the item itself.
export function isInLoop(graph: Graph, id: string): boolean {
  return graph.reach.get(id)!.has(id);
}

// Joins names for a sentence: "A", "A and B", "A, B and C".
export function joinNames(names: string[]): string {
  if (names.length <= 1) {
    return names.join('');
  }
  const allButLast = names.slice(0, -1).join(', ');
  const last = names[names.length - 1];
  return allButLast + ' and ' + last;
}
