// Checks the dependency links of a list of items and reports problems in plain English.
import { buildGraph, joinNames } from './graph';
import type { BacklogItem, DependencyIssue } from './types';

// The kinds of problem and what their itemIds contain:
//   SELF:     [the item]
//   MISSING:  [the item, the id it depends on that is not in the list]  (one issue per missing link)
//   CIRCULAR: all the items that depend on each other in a loop         (one issue per loop)
export function validateDependencies(items: BacklogItem[]): DependencyIssue[] {
  const graph = buildGraph(items);
  const issues: DependencyIssue[] = [];

  // ---- Problems with single items: depends on itself, or on something that is not in the list ----
  for (const item of graph.items) {
    const directDependencies = graph.deps.get(item.id)!;

    if (directDependencies.includes(item.id)) {
      issues.push({
        type: 'SELF',
        itemIds: [item.id],
        message: `"${item.title}" depends on itself.`,
      });
    }

    for (const dependencyId of directDependencies) {
      if (!graph.byId.has(dependencyId)) {
        issues.push({
          type: 'MISSING',
          itemIds: [item.id, dependencyId],
          message: `"${item.title}" depends on "${dependencyId}", which is not in the item list.`,
        });
      }
    }
  }

  // ---- Loops: two items are in the same loop when each one can reach the other ----
  const idsAlreadyInALoop = new Set<string>();

  for (const item of graph.items) {
    if (idsAlreadyInALoop.has(item.id)) {
      continue; // this item was already reported as part of an earlier loop
    }

    const reachableFromItem = graph.reach.get(item.id)!;

    // The other items that this item can reach AND that can reach this item back.
    const loopMates = graph.items.filter((other) => {
      if (other.id === item.id) {
        return false;
      }
      const itemReachesOther = reachableFromItem.has(other.id);
      const otherReachesItem = graph.reach.get(other.id)!.has(item.id);
      return itemReachesOther && otherReachesItem;
    });

    if (loopMates.length === 0) {
      continue; // not in a loop
    }

    const loop = [item, ...loopMates];
    for (const member of loop) {
      idsAlreadyInALoop.add(member.id);
    }

    const quotedTitles = loop.map((member) => `"${member.title}"`);
    issues.push({
      type: 'CIRCULAR',
      itemIds: loop.map((member) => member.id),
      message: `${joinNames(quotedTitles)} depend on each other in a loop, so none of them can be built first.`,
    });
  }

  return issues;
}
