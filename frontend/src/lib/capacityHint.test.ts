import { describe, expect, it } from 'vitest';
import { capacityHint } from './capacityHint';

// The e-commerce items: Registration 3, Login 5, Search 5, Cart 8, Payment 8, Notifications 3. Sprint capacity 20.
const ECOMMERCE = [3, 5, 5, 8, 8, 3];

describe('capacity hint', () => {
  it('says 3 picks can cover the whole capacity, because the 3 biggest items are 8 + 8 + 5 = 21 points', () => {
    const hint = capacityHint(20, ECOMMERCE, 3)!;
    expect(hint.kind).toBe('info');
    expect(hint.text).toContain('can cover the whole capacity');
  });

  it('explains what 2 picks can cover and how many picks one voter would need', () => {
    const hint = capacityHint(20, ECOMMERCE, 2)!;
    expect(hint.kind).toBe('info');
    expect(hint.text).toContain('at most 16 of them'); // 8 + 8
    expect(hint.text).toContain('allow at least 3 picks'); // 8 + 8 + 5 = 21 >= 20
    expect(hint.text).toContain('votes of all voters are added together');
  });

  it('always reminds that items with no votes are not added', () => {
    expect(capacityHint(20, ECOMMERCE, 3)!.text).toContain('get no votes are not added');
    expect(capacityHint(20, ECOMMERCE, 1)!.text).toContain('get no votes are not added');
  });

  it('warns when the chosen items together are smaller than the capacity', () => {
    const hint = capacityHint(20, [5, 5, 3], 3)!;
    expect(hint.kind).toBe('warning');
    expect(hint.text).toContain('add up to 13 points');
    expect(hint.text).toContain('cannot be full');
  });

  it('uses the singular for one pick', () => {
    expect(capacityHint(20, ECOMMERCE, 1)!.text).toContain('picks 1 item can cover');
  });

  it('gives no hint when there is nothing sensible to say', () => {
    expect(capacityHint(0, ECOMMERCE, 3)).toBeNull();
    expect(capacityHint(20, [5], 1)).toBeNull();
    expect(capacityHint(20, ECOMMERCE, 0)).toBeNull();
    expect(capacityHint(20, ECOMMERCE, 2.5)).toBeNull();
  });
});
