// Security tests: bad input, tricky text and things that must never leak.
// We send the kind of text an attacker would try, and we look at what the back end gives away in its answers.

import { startServer, stopServer, request, uniqueEmail, createAccount, createProject, addTeamMember, GOOD_PASSWORD } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

describe('bad input and leaks', () => {
  it('never gives away passwords, hashes or invitation links, and does not say which emails exist', async () => {
    // Go through the whole flow and collect the answers
    const signup = await request('POST', '/auth/signup', { body: { name: 'Leaky', email: uniqueEmail('leak'), password: GOOD_PASSWORD } });
    const account = await createAccount('Leaky Two');
    const login = await request('POST', '/auth/login', { body: { email: account.email, password: account.password } });
    const me = await request('GET', '/me', { token: account.token });
    const project = await createProject(account.token);
    await request('POST', `/projects/${project.id}/invitations`, { token: account.token, body: { name: 'Waiting', email: uniqueEmail('w') } });
    await addTeamMember(account.token, project.id);
    const members = await request('GET', `/projects/${project.id}/members`, { token: account.token });
    const waiting = await request('GET', `/projects/${project.id}/invitations`, { token: account.token });

    // No answer contains a bcrypt hash, the password itself or the secret link of an invitation
    for (const answer of [signup, login, me, members, waiting]) {
      const text = JSON.stringify(answer.body);
      expect(text).not.toContain('$2b$');
      expect(text).not.toContain('password_hash');
      expect(text).not.toContain(GOOD_PASSWORD);
    }
    expect(JSON.stringify(waiting.body)).not.toContain('token=');

    // The back end does not say which software it runs
    expect((await request('GET', '/health')).headers.get('x-powered-by')).toBe(null);

    // A wrong password and an unknown email give exactly the same answer
    const wrongPassword = await request('POST', '/auth/login', { body: { email: account.email, password: 'WrongPassword1' } });
    const unknownEmail = await request('POST', '/auth/login', { body: { email: uniqueEmail('nobody'), password: 'WrongPassword1' } });
    expect(wrongPassword.status).toBe(unknownEmail.status);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('treats SQL-style text, script text and strange ids as plain text, never as commands', async () => {
    const manager = await createAccount();

    // A project name that tries to delete the users table is saved exactly as typed, and the database is fine.
    const trick = "Robert'); DROP TABLE users;--";
    const created = await request('POST', '/projects', { token: manager.token, body: { name: trick } });
    const read = await request('GET', `/projects/${created.body.id}`, { token: manager.token });
    const stillLogsIn = await request('POST', '/auth/login', { body: { email: manager.email, password: manager.password } });
    expect(read.body.name).toBe(trick);
    expect(stillLogsIn.status).toBe(200);

    // SQL-style text as a login is refused as a bad request (not a crash, not a login).
    const sqlLogin = await request('POST', '/auth/login', { body: { email: "' OR '1'='1", password: "' OR '1'='1" } });
    expect(sqlLogin.status).toBe(400);

    // Script text is kept as plain text. The web page is responsible for showing it safely.
    const script = '<script>alert(1)</script>';
    const item = await request('POST', `/projects/${created.body.id}/items`, { token: manager.token, body: { title: script, storyPoints: 1 } });
    expect(item.body.title).toBe(script);

    // Ids that are not ids give 404, not a crash.
    for (const badId of ['not-an-id', "1' OR '1'='1", '../../etc/passwd']) {
      const answer = await request('GET', `/projects/${encodeURIComponent(badId)}`, { token: manager.token });
      expect(answer.status).toBe(404);
    }
  });

  it('answers broken JSON with a 400 and a request that is far too big with a 413', async () => {
    const broken = await request('POST', '/auth/login', { rawBody: '{ this is not json' });
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('INVALID_JSON');

    // The limit is 100 KB. We send about 200 KB.
    const huge = await request('POST', '/auth/login', { body: { email: 'a@b.com', password: 'a'.repeat(200 * 1024) } });
    expect(huge.status).toBe(413);
  });

  it('does not let a sign-up confirm itself, and locks the email code after 5 wrong guesses', async () => {
    // Extra fields that try to skip the email confirmation do not work.
    const sneaky = uniqueEmail('sneaky');
    await request('POST', '/auth/signup', { body: { name: 'Sneaky', email: sneaky, password: GOOD_PASSWORD, emailVerified: true } });
    const login = await request('POST', '/auth/login', { body: { email: sneaky, password: GOOD_PASSWORD } });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    // Sign up, read the real code from the mailbox, then guess wrong 5 times.
    const email = uniqueEmail('guess');
    await request('POST', '/auth/signup', { body: { name: 'Guesser', email, password: GOOD_PASSWORD } });
    const mailbox = await request('GET', `/dev/mailbox?email=${encodeURIComponent(email)}`);
    const realCode = mailbox.body[0].body.match(/\b(\d{6})\b/)[1];
    const wrongCode = realCode === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) {
      await request('POST', '/auth/verify-email', { body: { email, code: wrongCode } });
    }

    // Now even the real code is refused.
    const late = await request('POST', '/auth/verify-email', { body: { email, code: realCode } });
    expect(late.status).toBe(400);
    expect(late.body.error.code).toBe('INVALID_CODE');
  });

  it('allows only our own web site to call it, and hides the dev mailbox in production', async () => {
    const own = await request('GET', '/health', { headers: { origin: 'http://localhost:3000' } });
    const other = await request('GET', '/health', { headers: { origin: 'http://evil.example.com' } });
    expect(own.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(other.headers.get('access-control-allow-origin')).toBe(null);

    // The dev mailbox shows verification codes, so it must NOT exist on a real server.
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const mailbox = await request('GET', '/dev/mailbox');
    process.env.NODE_ENV = before;
    expect(mailbox.status).toBe(404);
  });
});
