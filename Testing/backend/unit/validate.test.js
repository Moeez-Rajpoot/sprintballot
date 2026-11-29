// Unit tests for lib/validate.ts (and the sign-up rules built on it)
// Every request is checked before it is used. A bad request must become a clear "400" error, never a crash.

import { parse, idParam, text, email, password } from '../../../backend/src/lib/validate';
import { signupSchema } from '../../../backend/src/services/auth';

// Runs a function that should fail, and gives back the error it threw.
function errorOf(work) {
  try {
    work();
  } catch (err) {
    return err;
  }
  return null;
}

describe('validation rules', () => {
  it('accepts a normal email (made lower case) and refuses bad ones, including "abc@gmail"', () => {
    expect(parse(email, '  Abc@Gmail.COM  ')).toBe('abc@gmail.com');

    for (const bad of ['', 'abc', '@gmail.com', 'abc@gmail', 'abc @gmail.com', 'a'.repeat(250) + '@gmail.com']) {
      const error = errorOf(() => parse(email, bad));

      expect(error.status, `"${bad.slice(0, 20)}" should be refused`).toBe(400);
    }
  });

  it('refuses passwords that are too short or too long, and text that is empty or too long', () => {
    expect(parse(password, '12345678')).toBe('12345678');
    expect(errorOf(() => parse(password, '1234567')).status).toBe(400);
    // A huge password could be used to slow the server down while it is hashed.
    expect(errorOf(() => parse(password, 'a'.repeat(201))).status).toBe(400);

    expect(parse(text(50), '  Hello  ')).toBe('Hello');
    expect(errorOf(() => parse(text(50), '    ')).status).toBe(400);
    expect(errorOf(() => parse(text(5), '123456')).status).toBe(400);
  });

  it('ignores extra fields, so nobody can sneak in "emailVerified" through sign-up', () => {
    const data = parse(signupSchema, { name: 'Ann', email: 'ann@example.com', password: 'GoodPassw0rd!', emailVerified: true });

    expect(data.emailVerified).toBeUndefined();
  });

  it('treats an id that is not an id (or an SQL trick) as "not found", not as a crash', () => {
    expect(errorOf(() => idParam('not-an-id')).status).toBe(404);
    expect(errorOf(() => idParam("1' OR '1'='1")).status).toBe(404);
  });
});
