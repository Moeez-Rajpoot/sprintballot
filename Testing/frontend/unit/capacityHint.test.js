// Unit tests for lib/capacityHint.ts
// When the Project Manager creates a proposal, the app gives a hint: "can the votes fill the sprint?"
// The function takes the sprint capacity, the story points of the chosen items and the number of picks
// per voter. It gives back a hint with a kind ("info" or "warning") and a text, or nothing at all.

import { capacityHint } from '@/lib/capacityHint';

describe('capacityHint', () => {
  it('gives no hint when there is nothing useful to say', () => {
    expect(capacityHint(0, [3, 5], 1)).toBe(null); // capacity is zero
    expect(capacityHint(10, [5], 1)).toBe(null); // only one item chosen
  });

  it('warns when the items are too small to ever fill the sprint', () => {
    // The sprint has 20 points, but the two items only add up to 8.
    const hint = capacityHint(20, [3, 5], 1);

    expect(hint.kind).toBe('warning');
    expect(hint.text).toContain('add up to 8 points');
  });

  it('tells the Project Manager how many picks a voter needs', () => {
    // Capacity 15, four items of 5 points. With 2 picks a voter reaches only 10 points.
    const hint = capacityHint(15, [5, 5, 5, 5], 2);

    expect(hint.kind).toBe('info');
    expect(hint.text).toContain('at most 10');
    expect(hint.text).toContain('at least 3 picks');
  });
});
