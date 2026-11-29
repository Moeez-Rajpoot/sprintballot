import { createHash } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { addMember, bearer, createProject, makeApp, PASSWORD, request, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
beforeEach(resetData);
afterAll(shutdown);

async function setup() {
  const pm = await signup(app, 'pm@example.com', 'PM');
  const projectId = await createProject(app, pm.token, 'Invite Project');
  return { pm, projectId };
}
const invite = (token: string, projectId: string, body: object) =>
  request(app).post(`/api/projects/${projectId}/invitations`).set(bearer(token)).send(body);
const tokenOf = (inviteUrl: string) => new URL(inviteUrl).searchParams.get('token')!;

describe('creating invitations', () => {
  it('returns an invite URL and stores only the SHA-256 hash of the token', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.inviteUrl).toMatch(/^http:\/\/localhost:3000\/accept-invite\?token=[0-9a-f]{64}$/);
    const token = tokenOf(res.body.inviteUrl);
    const stored = (await getPool().query('SELECT token_hash, expires_at FROM invitations')).rows[0];
    expect(stored.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(stored.token_hash).not.toBe(token);
    // Expires in 72 hours.
    const hours = (new Date(res.body.expiresAt).getTime() - Date.now()) / 3600000;
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThanOrEqual(72);
    // The token must not appear anywhere in the database except as a hash (the dev mailbox is the stand-in for email).
    const invitationsDump = JSON.stringify((await getPool().query('SELECT * FROM invitations')).rows);
    expect(invitationsDump).not.toContain(token);
  });

  it('writes the "email" to the dev mailbox', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'Alice@Example.com' });
    const mailbox = await request(app).get('/api/dev/mailbox');
    expect(mailbox.status).toBe(200);
    expect(mailbox.body).toHaveLength(1);
    expect(mailbox.body[0].to).toBe('alice@example.com');
    expect(mailbox.body[0].body).toContain(res.body.inviteUrl);
    const filtered = await request(app).get('/api/dev/mailbox?email=other@example.com');
    expect(filtered.body).toHaveLength(0);
  });

  it('is for the Project Manager only', async () => {
    const { pm, projectId } = await setup();
    const member = await addMember(app, pm.token, projectId, 'Bob', 'bob@example.com');
    const res = await invite(member.token, projectId, { name: 'C', email: 'c@example.com' });
    expect(res.status).toBe(403);
  });

  it('returns 404 for someone outside the project', async () => {
    const { projectId } = await setup();
    const other = await signup(app, 'other@example.com');
    expect((await invite(other.token, projectId, { name: 'C', email: 'c@example.com' })).status).toBe(404);
  });

  it('refuses people who are already members, and bad input', async () => {
    const { pm, projectId } = await setup();
    await addMember(app, pm.token, projectId, 'Bob', 'bob@example.com');
    const again = await invite(pm.token, projectId, { name: 'Bob', email: 'BOB@example.com' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_MEMBER');
    expect((await invite(pm.token, projectId, { name: 'X', email: 'nope' })).status).toBe(400);
    expect((await invite(pm.token, projectId, { email: 'x@example.com' })).status).toBe(400);
  });

  it('a newer invitation replaces the older one', async () => {
    const { pm, projectId } = await setup();
    const first = await invite(pm.token, projectId, { name: 'Dee', email: 'dee@example.com' });
    const second = await invite(pm.token, projectId, { name: 'Dee', email: 'dee@example.com' });
    expect((await request(app).get(`/api/invitations/${tokenOf(first.body.inviteUrl)}`)).status).toBe(410);
    expect((await request(app).get(`/api/invitations/${tokenOf(second.body.inviteUrl)}`)).status).toBe(200);
  });
});

describe('viewing and accepting', () => {
  it('shows only name, email, project name, expiry and whether the person already has an account', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const view = await request(app).get(`/api/invitations/${tokenOf(res.body.inviteUrl)}`);
    expect(view.status).toBe(200);
    expect(Object.keys(view.body).sort()).toEqual(['email', 'existingAccount', 'expiresAt', 'name', 'projectName', 'valid']);
    expect(view.body).toMatchObject({ valid: true, name: 'Alice', email: 'alice@example.com', projectName: 'Invite Project' });
  });

  it('accepting creates a Team Member account and logs them in; the PM never sees the password', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const accepted = await request(app).post(`/api/invitations/${tokenOf(res.body.inviteUrl)}/accept`).send({ password: PASSWORD });
    expect(accepted.status).toBe(201);
    expect(accepted.body.user.email).toBe('alice@example.com');
    const me = await request(app).get('/api/me').set(bearer(accepted.body.token));
    expect(me.body.projects).toEqual([{ id: projectId, name: 'Invite Project', role: 'TEAM_MEMBER', hasChainProposals: false }]);
    const members = await request(app).get(`/api/projects/${projectId}/members`).set(bearer(pm.token));
    expect(JSON.stringify(members.body)).not.toContain(PASSWORD);
    expect(JSON.stringify(members.body)).not.toContain('hash');
    const hash = (await getPool().query("SELECT password_hash FROM users WHERE email = 'alice@example.com'")).rows[0].password_hash;
    expect(hash).toMatch(/^\$2[aby]\$/);
    // The new member can log in with the password.
    const login = await request(app).post('/api/auth/login').send({ email: 'alice@example.com', password: PASSWORD });
    expect(login.status).toBe(200);
  });

  it('can only be used once (410 the second time)', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const token = tokenOf(res.body.inviteUrl);
    expect((await request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD })).status).toBe(201);
    const again = await request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD });
    expect(again.status).toBe(410);
    expect(again.body.error.code).toBe('INVITATION_USED');
    expect((await request(app).get(`/api/invitations/${token}`)).status).toBe(410);
  });

  it('two simultaneous accepts: exactly one succeeds', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const token = tokenOf(res.body.inviteUrl);
    const results = await Promise.all([
      request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD }),
      request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 410]);
    expect((await getPool().query('SELECT count(*)::int AS n FROM users WHERE email = $1', ['alice@example.com'])).rows[0].n).toBe(1);
  });

  it('refuses an expired invitation with 410', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const token = tokenOf(res.body.inviteUrl);
    await getPool().query("UPDATE invitations SET expires_at = now() - interval '1 minute'");
    const view = await request(app).get(`/api/invitations/${token}`);
    expect(view.status).toBe(410);
    expect(view.body.error.code).toBe('INVITATION_EXPIRED');
    const accept = await request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD });
    expect(accept.status).toBe(410);
    expect((await getPool().query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(1); // only the PM
  });

  it('unknown or malformed tokens give 404', async () => {
    expect((await request(app).get('/api/invitations/' + 'a'.repeat(64))).status).toBe(404);
    expect((await request(app).get('/api/invitations/short')).status).toBe(404);
    expect((await request(app).post('/api/invitations/' + 'b'.repeat(64) + '/accept').send({ password: PASSWORD })).status).toBe(404);
  });

  it('refuses a short password and keeps the invitation usable', async () => {
    const { pm, projectId } = await setup();
    const res = await invite(pm.token, projectId, { name: 'Alice', email: 'alice@example.com' });
    const token = tokenOf(res.body.inviteUrl);
    const bad = await request(app).post(`/api/invitations/${token}/accept`).send({ password: 'short' });
    expect(bad.status).toBe(400);
    expect((await request(app).post(`/api/invitations/${token}/accept`).send({ password: PASSWORD })).status).toBe(201);
  });

});

describe('inviting somebody who already has an account (a second project)', () => {
  const accept = (token: string, password: string) => request(app).post(`/api/invitations/${token}/accept`).send({ password });
  const projectsOf = async (token: string) => (await request(app).get('/api/projects').set(bearer(token))).body as { name: string; role: string }[];

  // Sam joins the first project through an invitation (and so sets a password), then gets invited to a second project.
  async function samInSecondProject() {
    const { pm, projectId } = await setup();
    const first = await invite(pm.token, projectId, { name: 'Sam', email: 'sam@example.com' });
    const sam = await accept(tokenOf(first.body.inviteUrl), PASSWORD);
    expect(sam.status).toBe(201);
    const secondProjectId = await createProject(app, pm.token, 'Second Project');
    const second = await invite(pm.token, secondProjectId, { name: 'Sam', email: 'sam@example.com' });
    return { pm, projectId, secondProjectId, sam, second };
  }

  it('tells the invitation page and the Project Manager that the person already has an account', async () => {
    const { second } = await samInSecondProject();
    expect(second.status).toBe(201);
    expect(second.body.existingAccount).toBe(true);
    const view = await request(app).get(`/api/invitations/${tokenOf(second.body.inviteUrl)}`);
    expect(view.body.existingAccount).toBe(true);
    const mail = (await getPool().query("SELECT body FROM dev_mailbox WHERE to_email = 'sam@example.com' ORDER BY created_at DESC")).rows[0];
    expect(mail.body).toContain('existing SprintBallot account');
    // A new person is told to set a password.
    const { pm, projectId } = await setup2();
    const fresh = await invite(pm.token, projectId, { name: 'New', email: 'new@example.com' });
    expect(fresh.body.existingAccount).toBe(false);
    expect((await request(app).get(`/api/invitations/${tokenOf(fresh.body.inviteUrl)}`)).body.existingAccount).toBe(false);
  });

  it('adds the existing account to the second project with its own password, without a new account', async () => {
    const { second, sam, secondProjectId } = await samInSecondProject();
    const joined = await accept(tokenOf(second.body.inviteUrl), PASSWORD);
    expect(joined.status).toBe(201);
    expect(joined.body.user.id).toBe(sam.body.user.id);                   // the same account
    expect((await getPool().query("SELECT count(*)::int AS n FROM users WHERE email = 'sam@example.com'")).rows[0].n).toBe(1);
    const mine = await projectsOf(joined.body.token);
    expect(mine.map((p) => p.name).sort()).toEqual(['Invite Project', 'Second Project']);
    expect(mine.every((p) => p.role === 'TEAM_MEMBER')).toBe(true);
    expect(joined.body.user.canCreateProjects).toBe(false);
    // The link works once.
    expect((await accept(tokenOf(second.body.inviteUrl), PASSWORD)).status).toBe(410);
    expect(secondProjectId).toBeTruthy();
  });

  it('refuses a wrong password, adds nothing and leaves the invitation usable', async () => {
    const { second, sam } = await samInSecondProject();
    const bad = await accept(tokenOf(second.body.inviteUrl), 'not-the-password-1');
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await projectsOf(sam.body.token))).toHaveLength(1);
    expect((await getPool().query("SELECT used_at FROM invitations WHERE email = 'sam@example.com' ORDER BY created_at DESC")).rows[0].used_at).toBeNull();
    expect((await accept(tokenOf(second.body.inviteUrl), PASSWORD)).status).toBe(201);
  });

  it('keeps a manager account a manager when it is invited into somebody else\'s project', async () => {
    const { pm, projectId } = await setup();
    const boss = await signup(app, 'boss@example.com', 'Boss');
    const inv = await invite(pm.token, projectId, { name: 'Boss', email: 'boss@example.com' });
    const joined = await accept(tokenOf(inv.body.inviteUrl), PASSWORD);
    expect(joined.status).toBe(201);
    expect(joined.body.user.id).toBe(boss.userId);
    expect(joined.body.user.canCreateProjects).toBe(true);
    const mine = await projectsOf(boss.token);
    expect(mine).toEqual([expect.objectContaining({ name: 'Invite Project', role: 'TEAM_MEMBER' })]);
  });

  it('refuses when the person became a member of the project in the meantime', async () => {
    const { pm, projectId } = await setup();
    const inv = await invite(pm.token, projectId, { name: 'Dup', email: 'dup@example.com' });
    const dup = await signup(app, 'dup@example.com', 'Dup');
    await getPool().query("INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'TEAM_MEMBER')", [projectId, dup.userId]);
    const res = await accept(tokenOf(inv.body.inviteUrl), PASSWORD);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_MEMBER');
  });
});

// A second, separate project manager + project for the "new person" check above.
async function setup2() {
  const pm = await signup(app, 'pm2@example.com', 'PM2');
  const projectId = await createProject(app, pm.token, 'Other Project');
  return { pm, projectId };
}
