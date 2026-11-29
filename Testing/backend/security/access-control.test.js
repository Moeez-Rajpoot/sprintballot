// Security tests: who may see and change what?
// A person who is logged in is still only allowed to touch their OWN projects.
//   - A stranger (not a member) must not even learn that the project exists: the answer is "404 not found".
//   - A Team Member may read, but only the Project Manager may change things: the answer is "403 forbidden".

import { startServer, stopServer, request, createAccount, createProject, createItem, addTeamMember } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

// A project with a manager, one item, one team member, and a complete stranger.
async function setUp() {
  const manager = await createAccount('The Manager');
  const project = await createProject(manager.token, 'Private Project');
  const item = await createItem(manager.token, project.id, 'Secret item', 5);
  const member = await addTeamMember(manager.token, project.id, 'The Member');
  const stranger = await createAccount('The Stranger');
  return { manager, project, item, member, stranger };
}

describe('access control', () => {
  it('shows a stranger nothing and lets them change nothing', async () => {
    const { manager, project, item, stranger } = await setUp();
    const token = stranger.token;

    // Reading: 404 (not 403), so the stranger cannot even tell that the project exists.
    for (const part of ['', '/members', '/items', '/sprints', '/proposals', '/history']) {
      const answer = await request('GET', `/projects/${project.id}${part}`, { token });
      expect(answer.status, `GET ${part}`).toBe(404);
    }

    // Changing: all refused
    const addItem = await request('POST', `/projects/${project.id}/items`, { token, body: { title: 'Sneaky', storyPoints: 1 } });
    const invite = await request('POST', `/projects/${project.id}/invitations`, { token, body: { name: 'Friend', email: 'friend@example.com' } });
    const edit = await request('PATCH', `/items/${item.id}`, { token, body: { title: 'Hacked' } });
    const removeItem = await request('DELETE', `/items/${item.id}`, { token });
    const removeProject = await request('DELETE', `/projects/${project.id}`, { token });
    for (const answer of [addItem, invite, edit, removeItem, removeProject]) {
      expect(answer.status).toBe(404);
    }

    // Nothing changed: the manager still sees the original data.
    const items = await request('GET', `/projects/${project.id}/items`, { token: manager.token });
    expect(items.body.map((i) => i.title)).toEqual(['Secret item']);
  });

  it('lets a Team Member read, but not change anything', async () => {
    const { project, item, member } = await setUp();
    const token = member.token;

    expect((await request('GET', `/projects/${project.id}/items`, { token })).status).toBe(200);

    // 403 = "I know who you are, but you are not allowed".
    const attempts = [
      request('POST', `/projects/${project.id}/items`, { token, body: { title: 'Mine', storyPoints: 1 } }),
      request('PATCH', `/items/${item.id}`, { token, body: { title: 'Changed' } }),
      request('DELETE', `/items/${item.id}`, { token }),
      request('PUT', `/items/${item.id}/dependencies`, { token, body: { dependsOn: [] } }),
      request('POST', `/projects/${project.id}/sprints`, { token, body: { name: 'Mine', capacity: 5 } }),
      request('POST', `/projects/${project.id}/invitations`, { token, body: { name: 'Friend', email: 'friend@example.com' } }),
      request('GET', `/projects/${project.id}/invitations`, { token }),
      request('DELETE', `/projects/${project.id}`, { token }),
    ];
    for (const answer of await Promise.all(attempts)) {
      expect(answer.status).toBe(403);
    }
  });

  it('does not add somebody to a project when the invitation link is used with a wrong password', async () => {
    // A person with an account is invited. An attacker has stolen the invitation link, but does not know the password.
    const { manager, project } = await setUp();
    const victim = await createAccount('The Victim');
    const invitation = (await request('POST', `/projects/${project.id}/invitations`, { token: manager.token, body: { name: 'The Victim', email: victim.email } })).body;
    const inviteToken = invitation.inviteUrl.split('token=')[1];

    const answer = await request('POST', `/invitations/${inviteToken}/accept`, { body: { password: 'NotTheRealPassword1' } });

    // Refused, and the victim is still not in the project
    expect(answer.status).toBe(401);
    const members = await request('GET', `/projects/${project.id}/members`, { token: manager.token });
    expect(members.body.map((m) => m.email)).not.toContain(victim.email);
  });
});
