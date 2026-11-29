// Unit tests for lib/tokens.ts
// This file makes the secret things of the back end: invitation links, email codes and login tokens.
// If these are weak or can be faked, the whole login system is not safe, so we check them carefully.

import jwt from 'jsonwebtoken';
import { TEST_JWT_SECRET } from '../env.js';
import { newInviteToken, hashToken, isTokenShape, newVerificationCode, signLoginToken, readLoginToken } from '../../../backend/src/lib/tokens';

describe('tokens', () => {
  it('makes invitation tokens that are random, have the right shape and are stored as a hash', () => {
    const token = newInviteToken();

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(newInviteToken()).not.toBe(token); // different every time
    expect(isTokenShape('not-a-token')).toBe(false);
    expect(hashToken(token)).not.toBe(token); // the token itself is never stored
  });

  it('makes email verification codes of exactly 6 digits, also when they start with zeros', () => {
    for (let i = 0; i < 100; i++) {
      expect(newVerificationCode()).toMatch(/^\d{6}$/);
    }
  });

  it('gives back the same user id that was put into a login token', () => {
    expect(readLoginToken(signLoginToken('user-42'))).toBe('user-42');
  });

  it('refuses login tokens that are fake, changed, expired or unsigned', () => {
    const real = signLoginToken('user-42');
    const lastCharacter = real.slice(-1);
    const changed = real.slice(0, -1) + (lastCharacter === 'a' ? 'b' : 'a');
    const otherSecret = jwt.sign({}, 'some-other-secret', { subject: 'user-42', expiresIn: '1h' });
    const expired = jwt.sign({}, TEST_JWT_SECRET, { subject: 'user-42', expiresIn: -10 });

    // A known attack: the attacker writes a token that says "no signature needed" (alg: none).
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'user-42' })).toString('base64url');
    const unsigned = `${header}.${payload}.`;

    for (const bad of ['hello', changed, otherSecret, expired, unsigned]) {
      expect(readLoginToken(bad)).toBe(null);
    }
  });
});
