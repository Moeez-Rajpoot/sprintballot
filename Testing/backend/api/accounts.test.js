// API workflow tests: accounts (sign up, confirm email, log in).
// These start the real back end and send real requests to it, with a real (test) database.
// In the tests no email is sent. The "email" with the 6-digit code is saved in the dev mailbox, and we read it from there.

import { startServer, stopServer, request, uniqueEmail, createAccount, GOOD_PASSWORD } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

describe('accounts', () => {
  it('signs up, gets a code in the mailbox, confirms the email and logs in', async () => {
    const email = uniqueEmail('journey');

    // Sign up: we get no login token yet, only the message that a code is needed.
    const signup = await request('POST', '/auth/signup', { body: { name: 'Ann', email, password: GOOD_PASSWORD } });
    expect(signup.status).toBe(201);
    expect(signup.body.verificationRequired).toBe(true);
    expect(signup.body.token).toBeUndefined();

    // The 6-digit code is in the (fake) mailbox.
    const mailbox = await request('GET', `/dev/mailbox?email=${encodeURIComponent(email)}`);
    const code = mailbox.body[0].body.match(/\b(\d{6})\b/)[1];

    // Confirm the email with the code. This logs the person in.
    const verified = await request('POST', '/auth/verify-email', { body: { email, code } });
    expect(verified.status).toBe(200);
    expect(verified.body.token).toBeTruthy();

    // Now a normal login works, also when the email is typed in capital letters.
    const login = await request('POST', '/auth/login', { body: { email: email.toUpperCase(), password: GOOD_PASSWORD } });
    expect(login.status).toBe(200);

    // "Who am I" shows the person.
    const me = await request('GET', '/me', { token: login.body.token });
    expect(me.body.name).toBe('Ann');
    expect(me.body.canCreateProjects).toBe(true);
  });

  it('refuses a sign-up with bad details or an email that is already used', async () => {
    const existing = await createAccount();
    const good = { name: 'Ann', email: uniqueEmail('bad'), password: GOOD_PASSWORD };

    // Bad details: 400 with a clear code
    for (const body of [{ ...good, email: 'abc@gmail' }, { ...good, password: '1234567' }, { ...good, name: '' }, {}]) {
      const answer = await request('POST', '/auth/signup', { body });

      expect(answer.status).toBe(400);
      expect(answer.body.error.code).toBe('VALIDATION_ERROR');
    }

    // An email that already has an account: 409
    const copy = await request('POST', '/auth/signup', { body: { ...good, email: existing.email } });
    expect(copy.status).toBe(409);
    expect(copy.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('refuses a wrong code, a wrong password and a login before the email is confirmed', async () => {
    const email = uniqueEmail('unconfirmed');
    await request('POST', '/auth/signup', { body: { name: 'Ann', email, password: GOOD_PASSWORD } });

    const wrongCode = await request('POST', '/auth/verify-email', { body: { email, code: '000000' } });
    expect(wrongCode.status).toBe(400);
    expect(wrongCode.body.error.code).toBe('INVALID_CODE');

    const early = await request('POST', '/auth/login', { body: { email, password: GOOD_PASSWORD } });
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    const active = await createAccount();
    const wrongPassword = await request('POST', '/auth/login', { body: { email: active.email, password: 'WrongPassword1' } });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});
