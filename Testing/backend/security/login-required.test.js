// Security tests: who is allowed in at all?
// Every private address must refuse a request that has no valid login token. We try many kinds of fake or broken tokens.

import jwt from 'jsonwebtoken';
import { TEST_JWT_SECRET } from '../env.js';
import { startServer, stopServer, request, createAccount } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

// Any valid-looking id. The requests must be refused before anybody looks for it.
const SOME_ID = '3f2b8c0e-1d4a-4c8e-9a57-6b0f2d1e7a11';

// One private address of each kind: [method, address].
const privateAddresses = [
  ['GET', '/me'],
  ['PUT', '/me/wallet'],
  ['GET', '/projects'],
  ['POST', '/projects'],
  ['DELETE', `/projects/${SOME_ID}`],
  ['POST', `/projects/${SOME_ID}/invitations`],
  ['POST', `/projects/${SOME_ID}/items`],
  ['PATCH', `/items/${SOME_ID}`],
  ['POST', `/projects/${SOME_ID}/sprints`],
  ['POST', `/projects/${SOME_ID}/proposals`],
  ['GET', `/proposals/${SOME_ID}/decision`],
  ['POST', `/proposals/${SOME_ID}/sync`],
];

describe('login required', () => {
  it('refuses private addresses when there is no token', async () => {
    for (const [method, address] of privateAddresses) {
      // A "GET" request cannot carry a body, all the other kinds get an empty one.
      const answer = await request(method, address, method === 'GET' ? {} : { body: {} });

      expect(answer.status, `${method} ${address}`).toBe(401);
      expect(answer.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('refuses fake, changed, expired and unsigned tokens, and accepts a real one', async () => {
    const account = await createAccount();
    const last = account.token.slice(-1);
    const changed = account.token.slice(0, -1) + (last === 'a' ? 'b' : 'a');
    const otherSecret = jwt.sign({}, 'the-attackers-own-secret', { subject: account.id, expiresIn: '1h' });
    const expired = jwt.sign({}, TEST_JWT_SECRET, { subject: account.id, expiresIn: -60 });
    const noSignature =
      Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: account.id })).toString('base64url') + '.';
    // The signature is fine, but the person it names has no account.
    const ghost = jwt.sign({}, TEST_JWT_SECRET, { subject: SOME_ID, expiresIn: '1h' });

    for (const fake of ['hello', changed, otherSecret, expired, noSignature, ghost]) {
      const answer = await request('GET', '/me', { token: fake });

      expect(answer.status).toBe(401);
    }

    // The wrong kind of "Authorization" header ("Basic" instead of "Bearer") is refused too.
    expect((await request('GET', '/me', { headers: { authorization: 'Basic dXNlcjpwYXNz' } })).status).toBe(401);

    // The control: a real token works. This proves the refusals above are not just "everything is refused".
    expect((await request('GET', '/me', { token: account.token })).status).toBe(200);
  });
});
