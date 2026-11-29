// Property-style checks on many randomly generated projects.
// The random generator is seeded, so every run produces the same projects.
import { describe, expect, it } from 'vitest';
import { rankItems, selectSprint, validateDependencies, type BacklogItem, type SprintPlan } from '../src';

// Small seeded random number generator (mulberry32).
function makeRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Project { items: BacklogItem[]; votes: Record<string, number>; capacity: number }

// Builds one random project. Some are clean (dependencies only point backwards),
// some are messy (loops, self links, missing ids, repeated ids, zero votes).
function randomProject(seed: number): Project {
  const random = makeRandom(seed);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const messy = random() < 0.4;
  const count = int(0, 14);
  const items: BacklogItem[] = [];
  for (let i = 0; i < count; i++) {
    const dependsOn: string[] = [];
    const wanted = int(0, 3);
    for (let d = 0; d < wanted; d++) {
      if (messy) {
        const roll = random();
        if (roll < 0.08) dependsOn.push('ghost');
        else if (roll < 0.14) dependsOn.push(`i${i}`);
        else dependsOn.push(`i${int(0, Math.max(0, count - 1))}`);
      } else if (i > 0) {
        dependsOn.push(`i${int(0, i - 1)}`);
      }
    }
    const id = messy && i > 0 && random() < 0.05 ? `i${int(0, i - 1)}` : `i${i}`; // sometimes a repeated id
    items.push({ id, title: `Item ${i}`, storyPoints: int(1, 13), dependsOn });
  }
  const votes: Record<string, number> = {};
  for (const it of items) if (random() < 0.8) votes[it.id] = int(0, 5);
  return { items, votes, capacity: int(0, 45) };
}

// Independent, simple version of "everything this item needs".
function closure(byId: Map<string, BacklogItem>, id: string): Set<string> {
  const result = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const current = byId.get(todo.pop()!);
    if (!current) continue;
    for (const dep of current.dependsOn) {
      if (!result.has(dep)) { result.add(dep); todo.push(dep); }
    }
  }
  return result;
}

function checkPlan(project: Project, plan: SprintPlan): void {
  const unique: BacklogItem[] = [];
  const byId = new Map<string, BacklogItem>();
  for (const it of project.items) if (!byId.has(it.id)) { byId.set(it.id, it); unique.push(it); }
  const votesOf = (id: string) => project.votes[id] ?? 0;

  // Every item appears exactly once, in selected or skipped.
  const listed = [...plan.selected.map((s) => s.itemId), ...plan.skipped.map((s) => s.itemId)];
  expect(new Set(listed).size).toBe(listed.length);
  expect([...listed].sort()).toEqual(unique.map((u) => u.id).sort());
  expect(plan.ranking).toHaveLength(unique.length);

  // Capacity and totals.
  const total = plan.selected.reduce((sum, s) => sum + s.storyPoints, 0);
  expect(plan.totalPoints).toBe(total);
  expect(total).toBeLessThanOrEqual(project.capacity);
  expect(plan.remaining).toBe(project.capacity - total);
  expect(plan.capacity).toBe(project.capacity);

  // Ranking: votes never go up, ties keep the candidate order.
  const position = new Map(unique.map((u, i) => [u.id, i]));
  plan.ranking.forEach((r, i) => {
    expect(r.rank).toBe(i + 1);
    expect(r.votes).toBe(votesOf(r.itemId));
    if (i > 0) {
      const before = plan.ranking[i - 1];
      expect(before.votes >= r.votes).toBe(true);
      if (before.votes === r.votes) expect(position.get(before.itemId)!).toBeLessThan(position.get(r.itemId)!);
    }
  });

  // Build order: numbered 1..n, and every prerequisite is selected and earlier.
  const orderOf = new Map(plan.selected.map((s) => [s.itemId, s.order]));
  plan.selected.forEach((s, i) => {
    expect(s.order).toBe(i + 1);
    for (const dep of byId.get(s.itemId)!.dependsOn) {
      expect(orderOf.has(dep)).toBe(true);
      expect(orderOf.get(dep)!).toBeLessThan(s.order);
    }
    // Reasons match the votes, and every REQUIRED_BY_OTHER item is really needed by a selected item.
    if (s.reason === 'VOTED') expect(votesOf(s.itemId)).toBeGreaterThan(0);
    else {
      expect(votesOf(s.itemId)).toBe(0);
      expect(s.requiredBy.length).toBeGreaterThan(0);
    }
    for (const by of s.requiredBy) {
      expect(orderOf.has(by)).toBe(true);
      expect(byId.get(by)!.dependsOn).toContain(s.itemId);
    }
    expect(s.detail.length).toBeGreaterThan(10);
  });

  // Skipped items: reason is true, and nothing skipped for capacity could still be added at the end.
  const selectedIds = new Set(orderOf.keys());
  for (const s of plan.skipped) {
    expect(s.detail.length).toBeGreaterThan(10);
    const needs = closure(byId, s.itemId);
    const hasLoop = needs.has(s.itemId) || [...needs].some((n) => closure(byId, n).has(n));
    const hasMissing = [s.itemId, ...needs].some((n) => byId.has(n) && byId.get(n)!.dependsOn.some((d) => !byId.has(d)));
    if (s.reason === 'CIRCULAR_DEPENDENCY') expect(hasLoop).toBe(true);
    else if (s.reason === 'MISSING_DEPENDENCY') { expect(hasMissing).toBe(true); expect(hasLoop).toBe(false); }
    else {
      expect(hasLoop || hasMissing).toBe(false);
      if (s.reason === 'NO_VOTES') expect(votesOf(s.itemId)).toBe(0);
      if (s.reason === 'TOO_LARGE') expect(s.storyPoints).toBeGreaterThan(project.capacity);
      if (s.reason === 'DOES_NOT_FIT') {
        expect(votesOf(s.itemId)).toBeGreaterThan(0);
        const union = new Set([...selectedIds, s.itemId, ...needs]);
        const unionPoints = [...union].reduce((sum, id) => sum + byId.get(id)!.storyPoints, 0);
        expect(unionPoints).toBeGreaterThan(project.capacity); // it truly could not be added at the end
      }
    }
  }
}

describe('property checks on random projects', () => {
  const RUNS = 400;

  it(`holds for ${RUNS} generated projects`, () => {
    let withSelection = 0;
    let withLoops = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const project = randomProject(seed);
      const plan = selectSprint(project);
      try {
        checkPlan(project, plan);
      } catch (error) {
        throw new Error(`Seed ${seed} failed: ${(error as Error).message}`);
      }
      if (plan.selected.length > 0) withSelection++;
      if (plan.skipped.some((s) => s.reason === 'CIRCULAR_DEPENDENCY')) withLoops++;
    }
    // Make sure the generator really covers interesting cases.
    expect(withSelection).toBeGreaterThan(RUNS / 2);
    expect(withLoops).toBeGreaterThan(0);
  });

  it('gives the same output for the same input (deterministic)', () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const project = randomProject(seed);
      const copy = JSON.parse(JSON.stringify(project)) as Project;
      expect(selectSprint(project)).toEqual(selectSprint(copy));
      expect(rankItems(project.items, project.votes)).toEqual(rankItems(copy.items, copy.votes));
    }
  });

  it('the generator itself is repeatable', () => {
    expect(randomProject(7)).toEqual(randomProject(7));
  });

  it('validateDependencies finds a problem exactly when some item is skipped for a dependency reason', () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const project = randomProject(seed);
      const plan = selectSprint(project);
      const broken = plan.skipped.some((s) => s.reason === 'CIRCULAR_DEPENDENCY' || s.reason === 'MISSING_DEPENDENCY');
      const issues = validateDependencies(project.items);
      // An item with a loop, self link or missing dependency can never be selected,
      // so a reported issue always shows up as a skipped item, and the other way round.
      expect(issues.length > 0).toBe(broken);
    }
  });
});
