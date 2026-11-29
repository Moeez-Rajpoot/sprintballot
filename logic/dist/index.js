"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  rankItems: () => rankItems,
  selectSprint: () => selectSprint,
  tallyBallots: () => tallyBallots,
  validateDependencies: () => validateDependencies,
  votesFromContractCounts: () => votesFromContractCounts
});
module.exports = __toCommonJS(index_exports);

// src/tally.ts
function tallyBallots(candidateIds, ballots) {
  const counts = {};
  for (const id of candidateIds) {
    counts[id] = 0;
  }
  for (const ballot of ballots) {
    const idsOnThisBallot = new Set(ballot);
    for (const id of idsOnThisBallot) {
      const isACandidate = Object.prototype.hasOwnProperty.call(counts, id);
      if (isACandidate) {
        counts[id] += 1;
      }
    }
  }
  return counts;
}
function votesFromContractCounts(candidateIds, counts) {
  if (candidateIds.length !== counts.length) {
    throw new RangeError(`Expected ${candidateIds.length} counts but received ${counts.length}.`);
  }
  const votes = {};
  for (let position = 0; position < candidateIds.length; position++) {
    const id = candidateIds[position];
    if (!Object.prototype.hasOwnProperty.call(votes, id)) {
      votes[id] = Number(counts[position]);
    }
  }
  return votes;
}

// src/graph.ts
function uniqueItems(items) {
  const idsSeen = /* @__PURE__ */ new Set();
  const result = [];
  for (const item of items) {
    if (idsSeen.has(item.id)) {
      continue;
    }
    idsSeen.add(item.id);
    result.push(item);
  }
  return result;
}
function withoutRepeats(ids) {
  const result = [];
  for (const id of ids) {
    if (!result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}
function buildGraph(input) {
  const items = uniqueItems(input);
  const byId = /* @__PURE__ */ new Map();
  for (const item of items) {
    byId.set(item.id, item);
  }
  const deps = /* @__PURE__ */ new Map();
  for (const item of items) {
    const declared = item.dependsOn ?? [];
    deps.set(item.id, withoutRepeats(declared));
  }
  const reach = /* @__PURE__ */ new Map();
  const missing = /* @__PURE__ */ new Map();
  for (const item of items) {
    const reachable = /* @__PURE__ */ new Set();
    const notFound = /* @__PURE__ */ new Set();
    const toVisit = [...deps.get(item.id)].reverse();
    while (toVisit.length > 0) {
      const id = toVisit.pop();
      if (!byId.has(id)) {
        notFound.add(id);
        continue;
      }
      if (reachable.has(id)) {
        continue;
      }
      reachable.add(id);
      const nextIds = [...deps.get(id)].reverse();
      toVisit.push(...nextIds);
    }
    reach.set(item.id, reachable);
    missing.set(item.id, notFound);
  }
  return { items, byId, deps, reach, missing };
}
function isInLoop(graph, id) {
  return graph.reach.get(id).has(id);
}
function joinNames(names) {
  if (names.length <= 1) {
    return names.join("");
  }
  const allButLast = names.slice(0, -1).join(", ");
  const last = names[names.length - 1];
  return allButLast + " and " + last;
}

// src/rank.ts
function votesOf(votes, id) {
  let count = 0;
  if (Object.prototype.hasOwnProperty.call(votes, id)) {
    count = votes[id];
  }
  if (Number.isFinite(count) && count > 0) {
    return count;
  }
  return 0;
}
function rankItems(items, votes) {
  const entries = uniqueItems(items).map((item, position) => {
    return { item, position, votes: votesOf(votes, item.id) };
  });
  entries.sort((first, second) => {
    if (first.votes !== second.votes) {
      return second.votes - first.votes;
    }
    return first.position - second.position;
  });
  return entries.map((entry, index) => {
    return {
      itemId: entry.item.id,
      title: entry.item.title,
      storyPoints: entry.item.storyPoints,
      votes: entry.votes,
      rank: index + 1
    };
  });
}

// src/validate.ts
function validateDependencies(items) {
  const graph = buildGraph(items);
  const issues = [];
  for (const item of graph.items) {
    const directDependencies = graph.deps.get(item.id);
    if (directDependencies.includes(item.id)) {
      issues.push({
        type: "SELF",
        itemIds: [item.id],
        message: `"${item.title}" depends on itself.`
      });
    }
    for (const dependencyId of directDependencies) {
      if (!graph.byId.has(dependencyId)) {
        issues.push({
          type: "MISSING",
          itemIds: [item.id, dependencyId],
          message: `"${item.title}" depends on "${dependencyId}", which is not in the item list.`
        });
      }
    }
  }
  const idsAlreadyInALoop = /* @__PURE__ */ new Set();
  for (const item of graph.items) {
    if (idsAlreadyInALoop.has(item.id)) {
      continue;
    }
    const reachableFromItem = graph.reach.get(item.id);
    const loopMates = graph.items.filter((other) => {
      if (other.id === item.id) {
        return false;
      }
      const itemReachesOther = reachableFromItem.has(other.id);
      const otherReachesItem = graph.reach.get(other.id).has(item.id);
      return itemReachesOther && otherReachesItem;
    });
    if (loopMates.length === 0) {
      continue;
    }
    const loop = [item, ...loopMates];
    for (const member of loop) {
      idsAlreadyInALoop.add(member.id);
    }
    const quotedTitles = loop.map((member) => `"${member.title}"`);
    issues.push({
      type: "CIRCULAR",
      itemIds: loop.map((member) => member.id),
      message: `${joinNames(quotedTitles)} depend on each other in a loop, so none of them can be built first.`
    });
  }
  return issues;
}

// src/sprint.ts
function pointsText(count) {
  if (count === 1) {
    return `${count} point`;
  }
  return `${count} points`;
}
function votesText(count) {
  if (count === 1) {
    return `${count} vote`;
  }
  return `${count} votes`;
}
function quoted(item) {
  return `"${item.title}"`;
}
function checkNumbers(items, capacity) {
  if (!Number.isFinite(capacity) || capacity < 0) {
    throw new RangeError("Sprint capacity must be a number that is zero or more.");
  }
  for (const item of items) {
    if (!Number.isFinite(item.storyPoints) || item.storyPoints < 0) {
      throw new RangeError(`Story points of item "${item.id}" must be a number that is zero or more.`);
    }
  }
}
function findDependencyProblem(graph, item) {
  const directDependencies = graph.deps.get(item.id);
  if (directDependencies.includes(item.id)) {
    return {
      reason: "CIRCULAR_DEPENDENCY",
      detail: `Skipped: ${quoted(item)} depends on itself, so it can never be built.`
    };
  }
  if (isInLoop(graph, item.id)) {
    return {
      reason: "CIRCULAR_DEPENDENCY",
      detail: `Skipped: ${quoted(item)} is part of a circular dependency, so there is no valid build order.`
    };
  }
  const reachableItemIds = graph.reach.get(item.id);
  let itemInALoop = void 0;
  for (const other of graph.items) {
    if (reachableItemIds.has(other.id) && isInLoop(graph, other.id)) {
      itemInALoop = other;
      break;
    }
  }
  if (itemInALoop) {
    return {
      reason: "CIRCULAR_DEPENDENCY",
      detail: `Skipped: ${quoted(item)} needs ${quoted(itemInALoop)}, which is part of a circular dependency.`
    };
  }
  const missingIds = Array.from(graph.missing.get(item.id));
  if (missingIds.length > 0) {
    const names = missingIds.map((id) => `"${id}"`);
    let verb = "are";
    if (missingIds.length === 1) {
      verb = "is";
    }
    return {
      reason: "MISSING_DEPENDENCY",
      detail: `Skipped: ${quoted(item)} depends, directly or through other items, on ${joinNames(names)}, which ${verb} not among the candidates of this proposal.`
    };
  }
  return null;
}
function findGroupToAdd(graph, item, alreadySelected) {
  const buildOrder = [];
  const visited = /* @__PURE__ */ new Set();
  function visit(current) {
    if (visited.has(current.id) || alreadySelected.has(current.id)) {
      return;
    }
    visited.add(current.id);
    for (const dependencyId of graph.deps.get(current.id)) {
      visit(graph.byId.get(dependencyId));
    }
    buildOrder.push(current);
  }
  visit(item);
  return buildOrder;
}
function selectSprint(input) {
  const items = input.items;
  const votes = input.votes;
  const capacity = input.capacity;
  checkNumbers(items, capacity);
  const graph = buildGraph(items);
  const ranking = rankItems(graph.items, votes);
  const rankedItemById = /* @__PURE__ */ new Map();
  for (const ranked of ranking) {
    rankedItemById.set(ranked.itemId, ranked);
  }
  const chosenItems = [];
  const chosenIds = /* @__PURE__ */ new Set();
  const prerequisitesAddedWith = /* @__PURE__ */ new Map();
  const skippedItems = [];
  let pointsUsed = 0;
  function skip(item, reason, detail) {
    skippedItems.push({
      itemId: item.id,
      title: item.title,
      storyPoints: item.storyPoints,
      reason,
      detail
    });
  }
  for (const ranked of ranking) {
    if (chosenIds.has(ranked.itemId)) {
      continue;
    }
    const item = graph.byId.get(ranked.itemId);
    const problem = findDependencyProblem(graph, item);
    if (problem) {
      skip(item, problem.reason, problem.detail);
      continue;
    }
    if (ranked.votes === 0) {
      skip(item, "NO_VOTES", `Skipped: nobody voted for ${quoted(item)} and no selected item needs it.`);
      continue;
    }
    if (item.storyPoints > capacity) {
      skip(
        item,
        "TOO_LARGE",
        `Skipped: ${quoted(item)} is ${pointsText(item.storyPoints)}, which is more than the whole sprint capacity of ${pointsText(capacity)}.`
      );
      continue;
    }
    const group = findGroupToAdd(graph, item, chosenIds);
    const prerequisites = group.filter((groupItem) => groupItem.id !== item.id);
    let cost = 0;
    for (const groupItem of group) {
      cost += groupItem.storyPoints;
    }
    const pointsLeft = capacity - pointsUsed;
    if (cost > pointsLeft) {
      let prerequisitesText = "";
      if (prerequisites.length > 0) {
        prerequisitesText = ` and its missing prerequisites (${joinNames(prerequisites.map(quoted))})`;
      }
      skip(
        item,
        "DOES_NOT_FIT",
        `Skipped: ${quoted(item)} has ${votesText(ranked.votes)} (rank ${ranked.rank}), but adding it${prerequisitesText} needs ${pointsText(cost)} and only ${pointsLeft} of the ${capacity} points were left. The next item in the ranking was tried instead.`
      );
      continue;
    }
    for (const groupItem of group) {
      chosenItems.push(groupItem);
      chosenIds.add(groupItem.id);
    }
    if (prerequisites.length > 0) {
      prerequisitesAddedWith.set(item.id, prerequisites.map((prerequisite) => prerequisite.title));
    }
    pointsUsed += cost;
  }
  const selected = [];
  for (let index = 0; index < chosenItems.length; index++) {
    const item = chosenItems[index];
    const itemVotes = votesOf(votes, item.id);
    const requiredBy = [];
    for (const other of chosenItems) {
      if (graph.deps.get(other.id).includes(item.id)) {
        requiredBy.push(other.id);
      }
    }
    const common = {
      itemId: item.id,
      title: item.title,
      storyPoints: item.storyPoints,
      requiredBy,
      order: index + 1
    };
    if (itemVotes > 0) {
      let prerequisitesSentence = "";
      const prerequisiteTitles = prerequisitesAddedWith.get(item.id);
      if (prerequisiteTitles) {
        const quotedTitles = prerequisiteTitles.map((title) => `"${title}"`);
        prerequisitesSentence = ` Its prerequisites (${joinNames(quotedTitles)}) were added with it.`;
      }
      const rank = rankedItemById.get(item.id).rank;
      selected.push({
        ...common,
        reason: "VOTED",
        detail: `Selected: ${quoted(item)} has ${votesText(itemVotes)} (rank ${rank}) and uses ${pointsText(item.storyPoints)}.${prerequisitesSentence}`
      });
    } else {
      const neededByTitles = [];
      for (const other of chosenItems) {
        if (requiredBy.includes(other.id)) {
          neededByTitles.push(quoted(other));
        }
      }
      let verb = "need";
      if (neededByTitles.length === 1) {
        verb = "needs";
      }
      selected.push({
        ...common,
        reason: "REQUIRED_BY_OTHER",
        detail: `Added because ${joinNames(neededByTitles)} ${verb} it first. It got no votes itself and uses ${pointsText(item.storyPoints)}.`
      });
    }
  }
  return {
    capacity,
    totalPoints: pointsUsed,
    remaining: capacity - pointsUsed,
    ranking,
    selected,
    skipped: skippedItems
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  rankItems,
  selectSprint,
  tallyBallots,
  validateDependencies,
  votesFromContractCounts
});
//# sourceMappingURL=index.js.map