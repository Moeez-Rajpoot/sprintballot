import { Wallet } from 'ethers';
import jwt from 'jsonwebtoken';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { bearer, linkWallet, makeApp, PASSWORD, request, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
beforeEach(resetData);
afterAll(shutdown);

describe('signup and login', () => {
  it('creates an account, stores a bcrypt hash and never returns the password', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Pat', email: 'Pat@Example.com', password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), name: 'Pat', email: 'pat@example.com', walletAddress: null, canCreateProjects: true });
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    const row = (await getPool().query('SELECT password_hash FROM users')).rows[0];
    expect(row.password_hash).toMatch(/^\$2[aby]\$04\$/); // bcrypt, cost 4 in test mode
    expect(row.password_hash).not.toContain(PASSWORD);
  });

  it('rejects bad input with a clear VALIDATION_ERROR', async () => {
    for (const body of [{}, { name: 'A', email: 'nope', password: PASSWORD }, { name: 'A', email: 'a@b.co', password: 'short' }, { name: '  ', email: 'a@b.co', password: PASSWORD }]) {
      const res = await request(app).post('/api/auth/signup').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(typeof res.body.error.message).toBe('string');
    }
  });

  it('rejects a duplicate email (any letter case) with 409', async () => {
    await signup(app, 'dup@example.com');
    const res = await request(app).post('/api/auth/signup').send({ name: 'X', email: 'DUP@example.com', password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('logs in with the right password and returns the same error for a wrong password and an unknown email', async () => {
    await signup(app, 'a@example.com');
    const ok = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toEqual(expect.any(String));
    const wrong = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'Wrong-pass-1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@example.com', password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects malformed JSON with 400 INVALID_JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('GET /me and tokens', () => {
  it('returns the profile with projects and roles', async () => {
    const { token } = await signup(app, 'me@example.com', 'Me');
    const project = await request(app).post('/api/projects').set(bearer(token)).send({ name: 'P1' });
    const me = await request(app).get('/api/me').set(bearer(token));
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ name: 'Me', email: 'me@example.com', walletAddress: null });
    expect(me.body.projects).toEqual([{ id: project.body.id, name: 'P1', role: 'PROJECT_MANAGER', hasChainProposals: false }]);
  });

  it('requires a valid token (missing, garbage, wrong secret, expired)', async () => {
    const { userId } = await signup(app, 'tok@example.com');
    const wrongSecret = jwt.sign({}, 'another-secret', { subject: userId });
    const expired = jwt.sign({}, 'test-secret', { subject: userId, expiresIn: -10 });
    for (const header of [undefined, 'Bearer garbage', `Bearer ${wrongSecret}`, `Bearer ${expired}`, 'Basic abc']) {
      const req = request(app).get('/api/me');
      if (header) req.set('Authorization', header);
      const res = await req;
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });
});

describe('wallet linking', () => {
  it('links a wallet from a signed message and stores the checksummed address', async () => {
    const { token } = await signup(app, 'w@example.com');
    const nonce = await request(app).get('/api/me/wallet-nonce').set(bearer(token));
    expect(nonce.body.message).toMatch(/^SprintBallot wallet link\nUser: [0-9a-f-]{36}\nNonce: [0-9a-f]{32}$/);
    const wallet = Wallet.createRandom();
    const res = await request(app)
      .put('/api/me/wallet')
      .set(bearer(token))
      .send({ address: wallet.address.toLowerCase(), signature: await wallet.signMessage(nonce.body.message) });
    expect(res.status).toBe(200);
    expect(res.body.walletAddress).toBe(wallet.address); // checksummed
    const me = await request(app).get('/api/me').set(bearer(token));
    expect(me.body.walletAddress).toBe(wallet.address);
  });

  it('refuses a signature made by a different key', async () => {
    const { token } = await signup(app, 'w2@example.com');
    const nonce = await request(app).get('/api/me/wallet-nonce').set(bearer(token));
    const claimed = Wallet.createRandom();
    const signer = Wallet.createRandom();
    const res = await request(app)
      .put('/api/me/wallet')
      .set(bearer(token))
      .send({ address: claimed.address, signature: await signer.signMessage(nonce.body.message) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('uses each nonce once: replaying the same signature fails', async () => {
    const { token } = await signup(app, 'w3@example.com');
    const nonce = await request(app).get('/api/me/wallet-nonce').set(bearer(token));
    const wallet = Wallet.createRandom();
    const body = { address: wallet.address, signature: await wallet.signMessage(nonce.body.message) };
    expect((await request(app).put('/api/me/wallet').set(bearer(token)).send(body)).status).toBe(200);
    const replay = await request(app).put('/api/me/wallet').set(bearer(token)).send(body);
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('NONCE_REQUIRED');
  });

  it('refuses a signature for another user\'s message (the message contains the user id)', async () => {
    const a = await signup(app, 'a2@example.com');
    const b = await signup(app, 'b2@example.com');
    const nonceA = await request(app).get('/api/me/wallet-nonce').set(bearer(a.token));
    await request(app).get('/api/me/wallet-nonce').set(bearer(b.token));
    const wallet = Wallet.createRandom();
    const res = await request(app)
      .put('/api/me/wallet')
      .set(bearer(b.token))
      .send({ address: wallet.address, signature: await wallet.signMessage(nonceA.body.message) });
    expect(res.status).toBe(400);
  });

  it('refuses an expired nonce', async () => {
    const { token } = await signup(app, 'w4@example.com');
    const nonce = await request(app).get('/api/me/wallet-nonce').set(bearer(token));
    await getPool().query("UPDATE users SET wallet_nonce_at = now() - interval '11 minutes'");
    const wallet = Wallet.createRandom();
    const res = await request(app)
      .put('/api/me/wallet')
      .set(bearer(token))
      .send({ address: wallet.address, signature: await wallet.signMessage(nonce.body.message) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NONCE_EXPIRED');
  });

  it('lets two accounts link the same wallet', async () => {
    const a = await signup(app, 'a3@example.com');
    const b = await signup(app, 'b3@example.com');
    const wallet = Wallet.createRandom();
    expect((await linkWallet(app, a.token, wallet)).status).toBe(200);
    expect((await linkWallet(app, b.token, wallet)).status).toBe(200);
    const mine = async (token: string) => (await request(app).get('/api/me').set(bearer(token))).body.walletAddress;
    expect(await mine(a.token)).toBe(wallet.address);
    expect(await mine(b.token)).toBe(wallet.address);
  });

  it('validates the request body', async () => {
    const { token } = await signup(app, 'w5@example.com');
    const res = await request(app).put('/api/me/wallet').set(bearer(token)).send({ address: 'nope', signature: '0x12' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
