// API workflow tests: inviting team members.
// The Project Manager invites a person. The person gets a secret link (in the tests the link comes back in the answer,
// because no email is set up). The person opens the link, chooses a password and joins the project as a Team Member.

import { startServer, stopServer, request, createAccount, createProject, addTeamMember, uniqueEmail, GOOD_PASSWORD } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

// The secret part of the link.
function tokenOf(invitation) {
  return invitation.inviteUrl.split('token=')[1];
}

async function newProject() {
  const manager = await createAccount();
  const project = await createProject(manager.token);
  return { manager, project };
}

// The Project Manager sends an invitation. Gives back the invitation.
async function invite(manager, project, email, name = 'Invited Person') {
  const answer = await request('POST', `/projects/${project.id}/invitations`, { token: manager.token, body: { name, email } });
  return answer.body;
}

describe('invitations', () => {
  it('invites a new person, who opens the link, chooses a password and joins as a Team Member', async () => {
    const { manager, project } = await newProject();
    const email = uniqueEmail('invited');

    const invitation = await invite(manager, project, email);
    expect(tokenOf(invitation)).toMatch(/^[0-9a-f]{64}$/);
    expect(invitation.existingAccount).toBe(false);

    // The person sees the project before accepting.
    const preview = await request('GET', `/invitations/${tokenOf(invitation)}`);
    expect(preview.body.projectName).toBe(project.name);

    // A weak password is refused, a good one works.
    const weak = await request('POST', `/invitations/${tokenOf(invitation)}/accept`, { body: { password: '123' } });
    expect(weak.status).toBe(400);
    const accepted = await request('POST', `/invitations/${tokenOf(invitation)}/accept`, { body: { password: GOOD_PASSWORD } });
    expect(accepted.status).toBe(201);
    expect(accepted.body.user.canCreateProjects).toBe(false); // team members cannot start projects

    const me = await request('GET', '/me', { token: accepted.body.token });
    expect(me.body.projects[0].role).toBe('TEAM_MEMBER');
  });

  it('lets a person who already has an account join with their existing password (bug found by hand)', async () => {
    const { manager, project } = await newProject();
    const existing = await createAccount('Already Here');

    const invitation = await invite(manager, project, existing.email, 'Already Here');
    const accepted = await request('POST', `/invitations/${tokenOf(invitation)}/accept`, { body: { password: existing.password } });

    expect(invitation.existingAccount).toBe(true);
    expect(accepted.status).toBe(201);
    expect(accepted.body.user.id).toBe(existing.id); // the same account, no second one
  });

  it('refuses a bad email and a person who is already a member', async () => {
    const { manager, project } = await newProject();
    const member = await addTeamMember(manager.token, project.id);

    const badEmail = await request('POST', `/projects/${project.id}/invitations`, { token: manager.token, body: { name: 'X', email: 'abc@gmail' } });
    expect(badEmail.status).toBe(400);

    const again = await request('POST', `/projects/${project.id}/invitations`, { token: manager.token, body: { name: 'Again', email: member.email } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_MEMBER');
  });

  it('lets a link work only once, and not at all when it is cancelled, replaced or made up', async () => {
    const { manager, project } = await newProject();

    // Used once: the second use is "gone" (410)
    const used = await invite(manager, project, uniqueEmail('once'));
    await request('POST', `/invitations/${tokenOf(used)}/accept`, { body: { password: GOOD_PASSWORD } });
    const second = await request('POST', `/invitations/${tokenOf(used)}/accept`, { body: { password: GOOD_PASSWORD } });
    expect(second.status).toBe(410);

    // Cancelled by the Project Manager
    const cancelled = await invite(manager, project, uniqueEmail('cancel'));
    await request('DELETE', `/projects/${project.id}/invitations/${cancelled.id}`, { token: manager.token });
    expect((await request('GET', `/invitations/${tokenOf(cancelled)}`)).status).toBe(404);

    // Replaced by a newer invitation for the same person
    const email = uniqueEmail('replace');
    const older = await invite(manager, project, email);
    const newer = await invite(manager, project, email);
    expect((await request('GET', `/invitations/${tokenOf(older)}`)).status).toBe(410);
    expect((await request('GET', `/invitations/${tokenOf(newer)}`)).status).toBe(200);

    // A link that was made up
    expect((await request('GET', `/invitations/${'ab'.repeat(32)}`)).status).toBe(404);
  });
});
