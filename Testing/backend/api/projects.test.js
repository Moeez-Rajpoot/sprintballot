// API workflow tests: projects.
// A Project Manager creates, reads and deletes a project. A team member can read it but cannot start new ones.

import { startServer, stopServer, request, createAccount, createProject, addTeamMember } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

describe('projects', () => {
  it('lets a Project Manager create a project and read it, with its members', async () => {
    const manager = await createAccount('The Manager');

    // The creator becomes the Project Manager.
    const created = await request('POST', '/projects', { token: manager.token, body: { name: 'Shop', description: 'An online shop' } });
    expect(created.status).toBe(201);
    expect(created.body.role).toBe('PROJECT_MANAGER');

    // A team member joins, then both can see the project.
    const member = await addTeamMember(manager.token, created.body.id, 'The Member');
    const asMember = await request('GET', `/projects/${created.body.id}`, { token: member.token });
    expect(asMember.status).toBe(200);
    expect(asMember.body.role).toBe('TEAM_MEMBER');

    // The manager always comes first in the list of members.
    const members = await request('GET', `/projects/${created.body.id}/members`, { token: manager.token });
    expect(members.body.map((m) => m.role)).toEqual(['PROJECT_MANAGER', 'TEAM_MEMBER']);
  });

  it('refuses a bad project name and does not let a team member create a project', async () => {
    const manager = await createAccount();
    const project = await createProject(manager.token);
    const member = await addTeamMember(manager.token, project.id);

    for (const name of ['   ', 'x'.repeat(121)]) {
      const answer = await request('POST', '/projects', { token: manager.token, body: { name } });
      expect(answer.status).toBe(400);
    }

    const byMember = await request('POST', '/projects', { token: member.token, body: { name: 'My own project' } });
    expect(byMember.status).toBe(403);
  });

  it('lets only the Project Manager delete a project', async () => {
    const manager = await createAccount();
    const project = await createProject(manager.token);
    const member = await addTeamMember(manager.token, project.id);

    const byMember = await request('DELETE', `/projects/${project.id}`, { token: member.token });
    expect(byMember.status).toBe(403);

    // 204 = done, nothing to send back. Afterwards the project cannot be found any more.
    const byManager = await request('DELETE', `/projects/${project.id}`, { token: manager.token });
    const afterwards = await request('GET', `/projects/${project.id}`, { token: manager.token });
    expect(byManager.status).toBe(204);
    expect(afterwards.status).toBe(404);
  });
});
