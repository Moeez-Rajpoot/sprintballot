import { describe, expect, it } from 'vitest';
import fixture from '../../shared/fixtures/ecommerce.json';
import { rankItems, selectSprint } from '../src';

describe('ecommerce fixture', () => {
  const plan = selectSprint({ items: fixture.items, votes: fixture.votes, capacity: fixture.capacity });
  it('ranks as expected', () => {
    expect(rankItems(fixture.items, fixture.votes).map((r) => r.itemId)).toEqual(fixture.expectedRanking);
    expect(plan.ranking.map((r) => r.itemId)).toEqual(fixture.expectedRanking);
  });
  it('gives the expected build order and 16 points', () => {
    expect(plan.selected.map((s) => s.itemId)).toEqual(fixture.expectedSprintBuildOrder);
    expect(plan.totalPoints).toBe(fixture.expectedTotalPoints);
  });
  it('skips payment and cart because they do not fit', () => {
    const skipped = Object.fromEntries(plan.skipped.map((s) => [s.itemId, s.reason]));
    expect(skipped).toEqual(fixture.expectedSkipped);
  });
});
