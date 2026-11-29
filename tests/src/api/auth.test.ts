// API integration tests: accounts, wallet linking and invitations (spec section 3).
// They run against the real back end, the real Postgres test database and a real Hardhat node.
import { describe, it, expect, beforeAll } from 'vitest';
import pg from 'pg';
import { Wallet, getAddress, verifyMessage } from 'ethers';
import { Api, PASSWORD, inviteAndAccept, linkWallet, signUpManager, uniqueEmail } from '../helpers/api.ts';
import { accounts, newProvider } from '../helpers/chain.ts';
import { TEST_DATABASE_URL } from '../helpers/stack.ts';
import { inject } from 'vitest';
import { API_PORT, startBackend } from '../helpers/stack.ts';

const api = new Api();
const wallets = accounts(newProvider());

describe('API: health and configuration', () => {
  it('A-01 GET /health answers ok', async () => {
    const res = await api.get('/health');
    expect(res.status).toBe(200);
  });

  it('A-02 GET /config gives the chain id, RPC URL, contract address and dev wallet flag', async () => {
    const res = await api.get('/config');
    expect(res.status).toBe(200);
    expect(res.body.chainId).toBe(31337);
    expect(typeof res.body.rpcUrl).toBe('string');
    expect(res.body.contractAddress.toLowerCase()).toBe(inject('stack').contractAddress.toLowerCase());
    expect(res.body.devWalletEnabled).toBe(true);
  });
});

describe('API: sign up, log in, who am I', () => {
  it('A-03 signup creates a Project Manager account; the password is never returned', async () => {
    const email = uniqueEmail('signup');
    const res = await api.post('/auth/signup', { name: 'Sam Signup', email, password: PASSWORD });
    expect(res.status).toBeLessThan(300);
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    expect(JSON.stringify(res.body).toLowerCase()).not.toContain('password_hash');
  });

  it('A-04 signup with an email that already exists is refused with 409', async () => {
    const email = uniqueEmail('dupe');
    await api.post('/auth/signup', { name: 'First', email, password: PASSWORD });
    const again = await api.post('/auth/signup', { name: 'Second', email: email.toUpperCase(), password: PASSWORD });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toEqual(expect.any(String));
  });

  it.each([
    ['a short password', { name: 'X', email: 'short@example.com', password: 'abc' }],
    ['an invalid email', { name: 'X', email: 'not-an-email', password: PASSWORD }],
    ['no name', { email: 'noname@example.com', password: PASSWORD }],
  ])('A-05 signup with %s is refused with 400 and the standard error body', async (_label, body) => {
    const res = await api.post('/auth/signup', body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toEqual(expect.any(String));
    expect(res.body.error.message).toEqual(expect.any(String));
  });

  it('A-06 login with the right password returns a token and the user', async () => {
    const pm = await signUpManager(api, 'login');
    expect(pm.token.split('.')).toHaveLength(3); // a JWT
    expect(pm.user.email).toBe(pm.email);
  });

  it('A-07 login with a wrong password or an unknown email is refused with 401', async () => {
    const pm = await signUpManager(api, 'badlogin');
    expect((await api.post('/auth/login', { email: pm.email, password: 'wrong-password' })).status).toBe(401);
    expect((await api.post('/auth/login', { email: uniqueEmail('nobody'), password: PASSWORD })).status).toBe(401);
  });

  it('A-08 GET /me needs a valid token and lists the projects with the role', async () => {
    expect((await api.get('/me')).status).toBe(401);
    expect((await api.get('/me', 'not-a-real-token')).status).toBe(401);
    const pm = await signUpManager(api, 'me');
    const project = await api.post('/projects', { name: 'Me Project' }, pm.token);
    const me = await api.get('/me', pm.token);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(pm.email);
    expect(me.body.walletAddress).toBeNull();
    expect(me.body.projects).toMatchObject([{ id: project.body.id, name: 'Me Project', role: 'PROJECT_MANAGER' }]);
    expect(JSON.stringify(me.body).toLowerCase()).not.toContain('password');
  });

  it('A-09 the database stores a password hash, not the password', async () => {
    const pm = await signUpManager(api, 'hash');
    const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    try {
      const { rows } = await pool.query('SELECT password_hash FROM users WHERE lower(email) = lower($1)', [pm.email]);
      expect(rows[0].password_hash).not.toContain(PASSWORD);
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/); // bcrypt
    } finally { await pool.end(); }
  });
});

describe('API: linking a wallet', () => {
  it('A-10 the nonce message has the agreed format', async () => {
    const pm = await signUpManager(api, 'nonce');
    const res = await api.get('/me/wallet-nonce', pm.token);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe(`SprintBallot wallet link\nUser: ${pm.user.id}\nNonce: ${res.body.nonce}`);
  });

  it('A-11 a correct signature links the wallet and the address is stored checksummed', async () => {
    const pm = await signUpManager(api, 'link');
    const wallet = Wallet.createRandom();
    const res = await linkWallet(api, pm.token, wallet);
    expect(res.status).toBeLessThan(300);
    const me = await api.get('/me', pm.token);
    expect(me.body.walletAddress).toBe(getAddress(wallet.address));
  });

  it('A-12 a signature from a different wallet is refused', async () => {
    const pm = await signUpManager(api, 'wrongsig');
    const nonce = await api.get('/me/wallet-nonce', pm.token);
    const signature = await Wallet.createRandom().signMessage(nonce.body.message);
    const claimed = Wallet.createRandom().address;
    expect(verifyMessage(nonce.body.message, signature)).not.toBe(claimed);
    const res = await api.put('/me/wallet', { address: claimed, signature }, pm.token);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect((await api.get('/me', pm.token)).body.walletAddress).toBeNull();
  });

  it('A-13 a nonce can be used only once (replaying the same signature is refused)', async () => {
    const pm = await signUpManager(api, 'replay');
    const wallet = Wallet.createRandom();
    const nonce = await api.get('/me/wallet-nonce', pm.token);
    const signature = await wallet.signMessage(nonce.body.message);
    expect((await api.put('/me/wallet', { address: wallet.address, signature }, pm.token)).status).toBeLessThan(300);
    const replay = await api.put('/me/wallet', { address: wallet.address, signature }, pm.token);
    expect(replay.status).toBeGreaterThanOrEqual(400);
  });

  it('A-14 the same wallet can be linked to two different accounts (the demo shares the Hardhat Dev wallets)', async () => {
    const one = await signUpManager(api, 'owner1');
    const two = await signUpManager(api, 'owner2');
    const wallet = Wallet.createRandom();
    expect((await linkWallet(api, one.token, wallet)).status).toBeLessThan(300);
    const second = await linkWallet(api, two.token, wallet);
    expect(second.status).toBeLessThan(300);
  });

  it('A-15 linking a wallet needs a logged-in user', async () => {
    expect((await api.get('/me/wallet-nonce')).status).toBe(401);
    expect((await api.put('/me/wallet', { address: wallets[1].address, signature: '0x00' })).status).toBe(401);
  });
});

describe('API: invitations (the Project Manager never sees a password)', () => {
  let pmToken: string;
  let projectId: string;
  beforeAll(async () => {
    const pm = await signUpManager(api, 'inviter');
    pmToken = pm.token;
    projectId = (await api.post('/projects', { name: 'Invite Project' }, pmToken)).body.id;
  });

  it('A-20 the Project Manager invites a member: link, expiry and no password in the answer', async () => {
    const email = uniqueEmail('newbie');
    const res = await api.post(`/projects/${projectId}/invitations`, { name: 'Nina Newbie', email }, pmToken);
    expect(res.status).toBe(201);
    expect(res.body.email).toBe(email);
    expect(res.body.inviteUrl).toMatch(/\/accept-invite\?token=[0-9a-f]{20,}/);
    const hours = (Date.parse(res.body.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(70);
    expect(hours).toBeLessThanOrEqual(72.1);
    expect(JSON.stringify(res.body).toLowerCase()).not.toContain('password');
  });

  it('A-21 the invitation "email" appears in the development mailbox and contains the link', async () => {
    const email = uniqueEmail('mailbox');
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Mia Mailbox', email }, pmToken);
    const box = await api.get(`/dev/mailbox?email=${encodeURIComponent(email)}`, pmToken);
    expect(box.status).toBe(200);
    expect(JSON.stringify(box.body)).toContain(new URL(invite.body.inviteUrl).searchParams.get('token')!);
  });

  it('A-22 the database keeps only the SHA-256 hash of the invitation token', async () => {
    const email = uniqueEmail('hashed');
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Hal Hashed', email }, pmToken);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    try {
      const { rows } = await pool.query('SELECT token_hash FROM invitations WHERE lower(email) = lower($1)', [email]);
      expect(rows).toHaveLength(1);
      expect(rows[0].token_hash).not.toBe(token);
      expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    } finally { await pool.end(); }
  });

  it('A-23 viewing an invitation shows only name, email, project name and expiry', async () => {
    const email = uniqueEmail('view');
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Vic View', email }, pmToken);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    const res = await api.get(`/invitations/${token}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['email', 'existingAccount', 'expiresAt', 'name', 'projectName', 'valid']);
    expect(res.body).toMatchObject({ valid: true, name: 'Vic View', email, projectName: 'Invite Project' });
  });

  it('A-24 accepting sets the member\'s own password, joins them as TEAM_MEMBER and logs them in', async () => {
    const email = uniqueEmail('accept');
    const joined = await inviteAndAccept(api, pmToken, projectId, 'Ann Accept', email);
    const me = await api.get('/me', joined.token);
    expect(me.body.projects).toMatchObject([{ id: projectId, name: 'Invite Project', role: 'TEAM_MEMBER' }]);
    expect((await api.post('/auth/login', { email, password: PASSWORD })).status).toBe(200);
  });

  it('A-25 the Project Manager can see the members but no password data', async () => {
    const members = await api.get(`/projects/${projectId}/members`, pmToken);
    expect(members.status).toBe(200);
    expect(members.body.length).toBeGreaterThanOrEqual(2);
    for (const m of members.body) {
      expect(Object.keys(m).sort()).toEqual(['email', 'name', 'role', 'userId', 'walletAddress']);
    }
    expect(JSON.stringify(members.body).toLowerCase()).not.toContain('password');
  });

  it('A-26 an invitation link can be used only once', async () => {
    const email = uniqueEmail('once');
    const joined = await inviteAndAccept(api, pmToken, projectId, 'Olly Once', email);
    const again = await api.post(`/invitations/${joined.inviteToken}/accept`, { password: 'AnotherPass1!' });
    expect([404, 409, 410]).toContain(again.status);
    expect(again.status).not.toBe(201);
    const view = await api.get(`/invitations/${joined.inviteToken}`);
    expect(view.status === 200 ? view.body.valid : false).toBe(false);
  });

  it('A-27 an unknown invitation token gives 404 and reveals nothing', async () => {
    const res = await api.get('/invitations/0000000000000000000000000000000000000000000000000000000000000000');
    expect(res.status).toBe(404);
    expect((await api.post('/invitations/00000000000000000000000000000000/accept', { password: PASSWORD })).status).toBe(404);
  });

  it('A-28 an expired invitation is refused with 410', async () => {
    const email = uniqueEmail('expired');
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Eve Expired', email }, pmToken);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    try {
      await pool.query("UPDATE invitations SET expires_at = now() - interval '1 hour' WHERE lower(email) = lower($1)", [email]);
    } finally { await pool.end(); }
    const res = await api.post(`/invitations/${token}/accept`, { password: PASSWORD });
    expect(res.status).toBe(410);
  });

  it('A-29 a password shorter than 8 characters is refused', async () => {
    const email = uniqueEmail('weak');
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Wes Weak', email }, pmToken);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    expect((await api.post(`/invitations/${token}/accept`, { password: 'short' })).status).toBe(400);
  });

  it('A-30 inviting an email that already has an account: the person joins with the existing password', async () => {
    const taken = uniqueEmail('taken');
    await api.post('/auth/signup', { name: 'Tom Taken', email: taken, password: PASSWORD });
    const invite = await api.post(`/projects/${projectId}/invitations`, { name: 'Tom Taken', email: taken }, pmToken);
    expect(invite.status).toBeLessThan(300);
    expect(invite.body.existingAccount).toBe(true);
    const token = new URL(invite.body.inviteUrl).searchParams.get('token')!;
    // A wrong password is refused, so a stolen link alone cannot add somebody's account to a project.
    expect((await api.post(`/invitations/${token}/accept`, { password: 'WrongPassword1!' })).status).toBe(401);
    expect((await api.post(`/invitations/${token}/accept`, { password: PASSWORD })).status).toBeLessThan(300);
  });

  it('A-31 a team member cannot invite anyone (403), and an outsider gets 404', async () => {
    const member = await inviteAndAccept(api, pmToken, projectId, 'Max Member', uniqueEmail('member'));
    const res = await api.post(`/projects/${projectId}/invitations`, { name: 'Friend', email: uniqueEmail('friend') }, member.token);
    expect(res.status).toBe(403);
    const outsider = await signUpManager(api, 'outsider');
    const res2 = await api.post(`/projects/${projectId}/invitations`, { name: 'Friend', email: uniqueEmail('friend') }, outsider.token);
    expect(res2.status).toBe(404);
  });
});

describe('API: settings that depend on the environment', () => {
  it('A-16 /config reports devWalletEnabled false when DEV_WALLET is not "true"', async () => {
    const other = await startBackend({ port: API_PORT + 2, contractAddress: inject('stack').contractAddress, devWallet: false });
    try {
      const res = await new Api(other.url).get('/config');
      expect(res.status).toBe(200);
      expect(res.body.devWalletEnabled).toBe(false);
    } finally { other.stop(); }
  });

  it('A-17 in production mode the development mailbox is not available', async () => {
    const other = await startBackend({ port: API_PORT + 3, contractAddress: inject('stack').contractAddress, nodeEnv: 'production' });
    try {
      const prodApi = new Api(other.url);
      const pm = await signUpManager(prodApi, 'prod');
      const res = await prodApi.get('/dev/mailbox', pm.token);
      expect(res.status).toBe(404);
      expect((await prodApi.get('/dev/mailbox')).status).toBe(404);
    } finally { other.stop(); }
  });
});
