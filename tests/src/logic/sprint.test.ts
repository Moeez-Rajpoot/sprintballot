// Requirement tests for the prioritisation and sprint logic (spec section 2), driven by the shared fixtures.
// Expected values were worked out by hand and are written in each fixture's "note".
import { describe, it, expect } from 'vitest';
import { rankItems, selectSprint, tallyBallots, validateDependencies, votesFromContractCounts } from '@sprintballot/logic';
import { loadFixture } from '../helpers/paths.ts';

const ids = (list: Array<{ itemId: string }>) => list.map((x) => x.itemId);
const skippedMap = (plan: any) => Object.fromEntries(plan.skipped.map((s: any) => [s.itemId, s.reason]));

// Check a plan against the common "expected..." fields of a fixture.
function expectPlan(plan: any, fx: { expectedRanking?: string[]; expectedSprintBuildOrder: string[]; expectedTotalPoints: number; expectedSkipped: Record<string, string>; capacity?: number }, capacity: number) {
  if (fx.expectedRanking) expect(ids(plan.ranking)).toEqual(fx.expectedRanking);
  expect(ids(plan.selected)).toEqual(fx.expectedSprintBuildOrder);
  expect(plan.totalPoints).toBe(fx.expectedTotalPoints);
  expect(plan.remaining).toBe(capacity - fx.expectedTotalPoints);
  expect(plan.capacity).toBe(capacity);
  expect(skippedMap(plan)).toEqual(fx.expectedSkipped);
}

describe('Logic: e-commerce example from the project flow (F8)', () => {
  const fx = loadFixture('ecommerce');
  const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });

  it('L-01 the ranking, build order, total points and skipped items are exactly as expected', () => {
    expectPlan(plan, fx, fx.capacity);
  });

  it('L-02 registration is pulled in because login needs it; payment and cart do not fit', () => {
    const registration = plan.selected.find((s) => s.itemId === 'registration')!;
    expect(registration.reason).toBe('REQUIRED_BY_OTHER');
    expect(registration.requiredBy).toContain('login');
    expect(plan.selected.find((s) => s.itemId === 'login')!.reason).toBe('VOTED');
    expect(plan.skipped.find((s) => s.itemId === 'payment')!.reason).toBe('DOES_NOT_FIT');
    expect(plan.skipped.find((s) => s.itemId === 'cart')!.reason).toBe('DOES_NOT_FIT');
  });

  it('L-03 the build order starts at 1 and every prerequisite comes before the item that needs it', () => {
    expect(plan.selected.map((s) => s.order)).toEqual([1, 2, 3, 4]);
    const position = new Map(plan.selected.map((s) => [s.itemId, s.order]));
    for (const item of fx.items) {
      if (!position.has(item.id)) continue;
      for (const dep of item.dependsOn) expect(position.get(dep)!).toBeLessThan(position.get(item.id)!);
    }
  });

  it('L-04 the plan skips an item that does not fit and carries on (it does not stop at the first one)', () => {
    // Payment is skipped but Notifications, further down the ranking, is still selected.
    expect(ids(plan.selected)).toContain('notifications');
    expect(ids(plan.ranking).indexOf('payment')).toBeLessThan(ids(plan.ranking).indexOf('notifications'));
  });

  it('L-05 every item gets exactly one place: selected or skipped, with a plain-English sentence', () => {
    const all = [...ids(plan.selected), ...ids(plan.skipped)].sort();
    expect(all).toEqual(fx.items.map((i: any) => i.id).sort());
    for (const entry of [...plan.selected, ...plan.skipped]) expect(entry.detail.length).toBeGreaterThan(10);
  });
});

describe('Logic: dependency chain pulled in by one item', () => {
  const fx = loadFixture('dependency_chain');
  const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });

  it('L-06 payment brings cart, login and registration with it, prerequisites first', () => {
    expectPlan(plan, fx, fx.capacity);
  });

  it('L-07 items that only came in as prerequisites are marked REQUIRED_BY_OTHER with who needs them', () => {
    for (const [itemId, requiredBy] of Object.entries<string[]>(fx.expectedRequiredBy)) {
      const entry = plan.selected.find((s) => s.itemId === itemId)!;
      expect(entry.reason).toBe('REQUIRED_BY_OTHER');
      expect(entry.requiredBy).toEqual(requiredBy);
    }
    expect(plan.selected.find((s) => s.itemId === 'payment')!.reason).toBe('VOTED');
  });

  it('L-08 an item with no votes that nothing needs is skipped as NO_VOTES even if it would fit', () => {
    const search = plan.skipped.find((s) => s.itemId === 'search')!;
    expect(search.reason).toBe('NO_VOTES');
    expect(plan.remaining).toBeGreaterThanOrEqual(search.storyPoints);
  });
});

describe('Logic: ties and ranking (F7)', () => {
  const fx = loadFixture('tie');

  it('L-10 tied items keep candidate order and story points never change the ranking', () => {
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    expectPlan(plan, fx, fx.capacity);
  });

  it('L-11 an exact fit (total equals capacity) is allowed', () => {
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    expect(plan.totalPoints).toBe(plan.capacity);
    expect(plan.remaining).toBe(0);
  });

  it('L-12 changing the candidate order changes the order of tied items, and nothing else', () => {
    const byId = new Map<string, any>(fx.items.map((i: any) => [i.id, i]));
    const items = fx.reordered.itemOrder.map((id: string) => byId.get(id));
    const plan = selectSprint({ items, votes: fx.votes, capacity: fx.capacity });
    expectPlan(plan, fx.reordered, fx.capacity);
  });

  it('L-13 rankItems sorts by votes descending, starts rank at 1 and returns every item', () => {
    const ranking = rankItems(fx.items, fx.votes);
    expect(ranking.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(ranking.map((r) => r.votes)).toEqual([2, 2, 2, 1]);
    expect(ranking.find((r) => r.itemId === 'alpha')!.storyPoints).toBe(8);
  });

  it('L-14 a missing entry in the vote counts is treated as zero votes', () => {
    const ranking = rankItems(fx.items, { alpha: 1 });
    expect(ids(ranking)[0]).toBe('alpha');
    expect(ranking.every((r) => r.votes >= 0)).toBe(true);
  });
});

describe('Logic: dependency problems', () => {
  const circular = loadFixture('circular_dependency');
  const missing = loadFixture('missing_dependency');

  it('L-20 validateDependencies reports the circular group a, b, c', () => {
    const issues = validateDependencies(circular.items);
    const cycle = issues.find((i) => i.type === 'CIRCULAR')!;
    expect(cycle).toBeTruthy();
    expect([...cycle.itemIds].sort()).toEqual(circular.expectedCycleMembers);
    expect(cycle.message.length).toBeGreaterThan(5);
  });

  it('L-21 validateDependencies reports an item that depends on itself', () => {
    const issues = validateDependencies(circular.selfDependency.items);
    const self = issues.filter((i) => i.type === 'SELF');
    expect(self.flatMap((i) => i.itemIds)).toEqual(circular.selfDependency.expectedSelfItems);
  });

  it('L-22 validateDependencies reports a dependency on an item that is not a candidate', () => {
    const issues = validateDependencies(missing.items);
    const m = issues.filter((i) => i.type === 'MISSING');
    expect(m.length).toBeGreaterThan(0);
    for (const id of missing.expectedMissingItems) expect(m.some((i) => i.itemIds.includes(id))).toBe(true);
  });

  it('L-23 a clean project has no dependency issues', () => {
    expect(validateDependencies(loadFixture('ecommerce').items)).toEqual([]);
  });

  it('L-24 selection skips every item in a circular dependency, and items that need one', () => {
    const plan = selectSprint({ items: circular.items, votes: circular.votes, capacity: circular.capacity });
    expectPlan(plan, circular, circular.capacity);
  });

  it('L-25 selection skips an item with a missing dependency, and items that need it', () => {
    const plan = selectSprint({ items: missing.items, votes: missing.votes, capacity: missing.capacity });
    expectPlan(plan, missing, missing.capacity);
  });
});

describe('Logic: capacity edge cases', () => {
  it('L-30 an item bigger than the whole sprint is TOO_LARGE; an item that needs it does not fit', () => {
    const fx = loadFixture('item_too_large');
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    expectPlan(plan, fx, fx.capacity);
  });

  it('L-31 a project with one item: selected when it fits', () => {
    const fx = loadFixture('single_item');
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    expectPlan(plan, fx, fx.capacity);
  });

  it.each(['capacity too small', 'no votes'])('L-32 a project with one item, variant "%s"', (label) => {
    const fx = loadFixture('single_item');
    const v = fx.variants.find((x: any) => x.label === label);
    const plan = selectSprint({ items: fx.items, votes: v.votes, capacity: v.capacity });
    expectPlan(plan, v, v.capacity);
  });

  it('L-33 quorum fixture: the counts of the reached case give the expected sprint', () => {
    const fx = loadFixture('quorum_not_reached');
    const r = fx.reachedCase;
    const plan = selectSprint({ items: fx.items, votes: r.votes, capacity: fx.capacity });
    expectPlan(plan, r, fx.capacity);
  });

  it('L-34 zero capacity selects nothing and does not crash', () => {
    const fx = loadFixture('ecommerce');
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: 0 });
    expect(plan.selected).toEqual([]);
    expect(plan.totalPoints).toBe(0);
    expect(plan.skipped).toHaveLength(fx.items.length);
  });
});

describe('Logic: votes from ballots and from contract counts (F7)', () => {
  it('L-40 tallyBallots gives one vote per selected item and zero for items nobody chose', () => {
    const fx = loadFixture('ecommerce_ballots');
    const votes = tallyBallots(fx.candidateOrder, Object.values(fx.ballotsByMember) as string[][]);
    expect(fx.candidateOrder.map((id: string) => votes[id])).toEqual(fx.expectedCountsByPosition);
  });

  it('L-41 votesFromContractCounts maps count position i to candidate i', () => {
    const fx = loadFixture('ecommerce_ballots');
    const votes = votesFromContractCounts(fx.candidateOrder, fx.expectedCountsByPosition);
    expect(votes).toEqual(loadFixture('ecommerce').votes);
  });

  it('L-42 votesFromContractCounts accepts bigint values (ethers v6 returns bigint)', () => {
    expect(votesFromContractCounts(['a', 'b'], [2n, 0n])).toEqual({ a: 2, b: 0 });
  });

  it('L-43 the e-commerce ballots lead to the expected sprint backlog (ballots -> counts -> plan)', () => {
    const fx = loadFixture('ecommerce');
    const b = loadFixture('ecommerce_ballots');
    const votes = votesFromContractCounts(b.candidateOrder, b.expectedCountsByPosition);
    const plan = selectSprint({ items: fx.items, votes, capacity: fx.capacity });
    expect(ids(plan.selected)).toEqual(fx.expectedSprintBuildOrder);
    expect(plan.totalPoints).toBe(fx.expectedTotalPoints);
  });
});

describe('Logic: safety of the function itself', () => {
  const names = ['ecommerce', 'tie', 'circular_dependency', 'missing_dependency', 'item_too_large', 'dependency_chain'];

  it.each(names)('L-50 %s: same input gives the same output, and the input is not changed', (name) => {
    const fx = loadFixture(name);
    const before = JSON.stringify(fx.items) + JSON.stringify(fx.votes);
    const one = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    const two = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    expect(JSON.stringify(two)).toBe(JSON.stringify(one));
    expect(JSON.stringify(fx.items) + JSON.stringify(fx.votes)).toBe(before);
  });

  it.each(names)('L-51 %s: totals add up and never go over capacity', (name) => {
    const fx = loadFixture(name);
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    const sum = plan.selected.reduce((t, s) => t + s.storyPoints, 0);
    expect(plan.totalPoints).toBe(sum);
    expect(plan.totalPoints).toBeLessThanOrEqual(plan.capacity);
    expect(plan.remaining).toBe(plan.capacity - plan.totalPoints);
    expect(plan.ranking).toHaveLength(fx.items.length);
    expect(plan.selected.length + plan.skipped.length).toBe(fx.items.length);
  });

  it.each(names)('L-52 %s: every selected item has all its prerequisites selected and earlier', (name) => {
    const fx = loadFixture(name);
    const plan = selectSprint({ items: fx.items, votes: fx.votes, capacity: fx.capacity });
    const order = new Map(plan.selected.map((s) => [s.itemId, s.order]));
    for (const item of fx.items) {
      if (!order.has(item.id)) continue;
      for (const dep of item.dependsOn) {
        expect(order.has(dep), `${item.id} needs ${dep}`).toBe(true);
        expect(order.get(dep)!).toBeLessThan(order.get(item.id)!);
      }
    }
  });
});
