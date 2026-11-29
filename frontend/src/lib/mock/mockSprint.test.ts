import { describe, expect, it } from 'vitest';
import fixture from '../../../../shared/fixtures/ecommerce.json';
import { planSprint } from './mockSprint';

describe('mock sprint rules (same example as the logic package)', () => {
  const plan = planSprint(fixture.items, fixture.votes, fixture.capacity);

  it('gives the expected ranking', () => {
    expect(plan.ranking.map((r) => r.itemId)).toEqual(fixture.expectedRanking);
  });
  it('gives the expected build order and total', () => {
    expect(plan.selected.map((s) => s.itemId)).toEqual(fixture.expectedSprintBuildOrder);
    expect(plan.totalPoints).toBe(fixture.expectedTotalPoints);
  });
  it('skips payment and cart because they do not fit', () => {
    const skipped = Object.fromEntries(plan.skipped.map((s) => [s.itemId, s.reason]));
    expect(skipped).toEqual(fixture.expectedSkipped);
  });
  it('marks registration as needed by login', () => {
    const reg = plan.selected.find((s) => s.itemId === 'registration')!;
    expect(reg.reason).toBe('REQUIRED_BY_OTHER');
    expect(reg.requiredBy).toEqual(['login']);
  });
});
