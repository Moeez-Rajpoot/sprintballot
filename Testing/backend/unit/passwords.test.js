// Unit tests for lib/passwords.ts
// Passwords are never saved as text. We save a "hash" and compare against it.

import { hashPassword, checkPassword } from '../../../backend/src/lib/passwords';

describe('passwords', () => {
  it('stores only a hash, accepts the right password and refuses a wrong one', async () => {
    const hash = await hashPassword('MySecret123');

    expect(hash).not.toContain('MySecret123');
    expect(await checkPassword('MySecret123', hash)).toBe(true);
    expect(await checkPassword('mysecret123', hash)).toBe(false);

    // Each hash has its own random "salt", so two people with the same password do not have the same hash.
    expect(await hashPassword('MySecret123')).not.toBe(hash);
  });
});
