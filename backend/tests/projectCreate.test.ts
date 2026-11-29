// Only managers create projects. A person who joined by invitation is a team member and cannot start a project.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { runMigrations } from '../src/migrate';
import { seed } from '../src/seed';
import { addMember, bearer, createProject, makeApp, request, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
beforeEach(resetData);
afterAll(shutdown);

const loginAs = async (email: string) =>
  (await request(app).post('/api/auth/login').send({ email, password: 'Passw0rd!' })).body.token as string;
const create = (token: string, name = 'My project') => request(app).post('/api/projects').set(bearer(token)).send({ name });

describe('who can create a project', () => {
  it('lets an account made by public signup create one, and says so on the account', async () => {
    const pm = await signup(app, 'boss@example.com', 'Boss');
    const me = await request(app).get('/api/me').set(bearer(pm.token));
    expect(me.body.canCreateProjects).toBe(true);
    const res = await create(pm.token);
    expect(res.status).toBe(201);
    expect(res.body.role).toBe('PROJECT_MANAGER');
  });

  it('refuses a team member who joined by invitation, and tells them why', async () => {
    const pm = await signup(app, 'boss2@example.com', 'Boss');
    const projectId = await createProject(app, pm.token);
    const member = await addMember(app, pm.token, projectId, 'Sam', 'sam@example.com');
    const me = await request(app).get('/api/me').set(bearer(member.token));
    expect(me.body.canCreateProjects).toBe(false);

    const res = await create(member.token, 'Sam wants to be a manager');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(res.body.error.message).toMatch(/Project Manager/);
    // Nothing was created: the member still has only the one project they were invited to.
    const mine = await request(app).get('/api/projects').set(bearer(member.token));
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].role).toBe('TEAM_MEMBER');
  });

  it('also tells a member who logs in again', async () => {
    const pm = await signup(app, 'boss3@example.com', 'Boss');
    const projectId = await createProject(app, pm.token);
    await addMember(app, pm.token, projectId, 'Kim', 'kim@example.com');
    const login = await request(app).post('/api/auth/login').send({ email: 'kim@example.com', password: 'Passw0rd!' });
    expect(login.body.user.canCreateProjects).toBe(false);
  });
});

describe('the demo accounts', () => {
  it('lets Moeez create projects and nobody else on the demo team', async () => {
    await seed();
    expect((await create(await loginAs('moeez@example.com'), 'Moeez second project')).status).toBe(201);
    for (const email of ['arjun@example.com', 'ridam@example.com', 'amrit@example.com', 'saeed@example.com']) {
      expect((await create(await loginAs(email))).status).toBe(403);
    }
  });

  it('takes the right away from a demo team account that had it, when the seed runs again', async () => {
    await seed();
    await getPool().query("UPDATE users SET can_create_projects = true WHERE email = 'arjun@example.com'");
    expect((await create(await loginAs('arjun@example.com'))).status).toBe(201);
    await seed();
    expect((await create(await loginAs('arjun@example.com'), 'Second try')).status).toBe(403);
  });
});

describe('the migration', () => {
  it('turns the right off for people who accepted an invitation before it existed, and keeps it for managers', async () => {
    const pm = await signup(app, 'boss4@example.com', 'Boss');
    const projectId = await createProject(app, pm.token);
    const member = await addMember(app, pm.token, projectId, 'Lee', 'lee@example.com');
    // Pretend the column did not exist yet: everybody has the default, then the migration's UPDATE runs.
    await getPool().query('UPDATE users SET can_create_projects = true');
    const sql = (await import('node:fs')).readFileSync(new URL('../migrations/004_can_create_projects.sql', import.meta.url), 'utf8');
    await getPool().query(sql.slice(sql.indexOf('UPDATE')));
    const flag = async (email: string) => (await getPool().query('SELECT can_create_projects AS f FROM users WHERE email = $1', [email])).rows[0].f;
    expect(await flag('lee@example.com')).toBe(false);
    expect(await flag('boss4@example.com')).toBe(true);
    expect(member.userId).toBeTruthy();
    await runMigrations(); // nothing left to apply, must not fail
  });
});
