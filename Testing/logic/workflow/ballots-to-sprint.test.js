// Workflow tests for the logic package: the whole journey in one go.
// ballots (who voted for what)  ->  vote counts  ->  ranking  ->  sprint plan
// These tests use the pieces together, the way the real app does when a proposal is finalised.

import { tallyBallots, votesFromContractCounts, selectSprint, validateDependencies } from '../../../logic/src/index';
import { item } from '../helpers.js';

// A small online-shop backlog. Payment needs the Shopping Cart, and the Cart needs Login, and Login needs Registration.
const shopItems = [
  item('reg', 'User Registration', 3),
  item('login', 'Login', 3, ['reg']),
  item('search', 'Product Search', 4),
  item('notify', 'Notifications', 2),
  item('cart', 'Shopping Cart', 5, ['login']),
  item('pay', 'Payment', 8, ['cart', 'login', 'reg']),
];

// Five team members vote. Each picks the items they want.
const shopBallots = [
  ['login', 'search', 'notify'],
  ['login', 'search', 'pay'],
  ['login', 'notify', 'cart'],
  ['login', 'search', 'notify'],
  ['login', 'search', 'pay'],
];

const ids = shopItems.map((i) => i.id);

describe('from ballots to a sprint plan: the online shop', () => {
  it('counts the votes and builds the sprint: Registration first because Login needs it', () => {
    const votes = tallyBallots(ids, shopBallots);

    // Login got all 5 votes, Registration got none (people only need it indirectly).
    expect(votes).toEqual({ reg: 0, login: 5, search: 4, notify: 3, cart: 1, pay: 2 });

    // Login + Registration = 6 points. Search 4 -> 10. Notifications 2 -> 12. Full.
    const plan = selectSprint({ items: shopItems, votes, capacity: 12 });
    expect(plan.selected.map((s) => s.title)).toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(plan.totalPoints).toBe(12);

    // Payment and the Shopping Cart are left out, because they do not fit.
    expect(plan.skipped.map((s) => s.title).sort()).toEqual(['Payment', 'Shopping Cart']);
    expect(plan.skipped.every((s) => s.reason === 'DOES_NOT_FIT')).toBe(true);
  });

  it('gives the same plan from the smart contract counts, and fits everything when the sprint is big enough', () => {
    // The contract returns the counts by position, in the order of the items.
    const contractCounts = [0n, 5n, 4n, 3n, 1n, 2n];

    const fromBallots = selectSprint({ items: shopItems, votes: tallyBallots(ids, shopBallots), capacity: 12 });
    const fromContract = selectSprint({ items: shopItems, votes: votesFromContractCounts(ids, contractCounts), capacity: 12 });
    expect(fromContract).toEqual(fromBallots);

    // Everything together is 3 + 3 + 4 + 2 + 5 + 8 = 25 points, and the backlog has no dependency problem.
    const bigSprint = selectSprint({ items: shopItems, votes: tallyBallots(ids, shopBallots), capacity: 25 });
    expect(validateDependencies(shopItems)).toEqual([]);
    expect(bigSprint.selected.length).toBe(6);
    expect(bigSprint.skipped).toEqual([]);
  });
});
