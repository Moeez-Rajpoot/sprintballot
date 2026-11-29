// Unit tests for lib/errors.ts
// When something goes wrong (the wallet, the server, the smart contract), the app must show
// one plain sentence and not a scary technical message.

import { plainErrorMessage, ApiError } from '@/lib/errors';

describe('plainErrorMessage', () => {
  it('shows the sentence of the server for an API error', () => {
    const error = new ApiError(404, 'NOT_FOUND', 'Project not found');

    expect(plainErrorMessage(error)).toBe('Project not found');
  });

  it('explains wallet and smart contract errors in plain words', () => {
    // ACTION_REJECTED is what the wallet sends when you press "Reject".
    expect(plainErrorMessage({ code: 'ACTION_REJECTED' })).toBe('You rejected the request in your wallet, so nothing was sent.');

    // The contract refuses a second vote with the error "AlreadyVoted".
    expect(plainErrorMessage({ revert: { name: 'AlreadyVoted' } })).toBe('You have already voted on this proposal.');
  });
});
