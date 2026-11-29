// Small shared helpers for the API and security tests, so the tests themselves stay short and easy to read.

import { createApp } from '../../backend/src/app';
import { closePool } from '../../backend/src/db';

let server = null;
let baseUrl = '';

// Starts the real back end (on a free port) so the tests can send real HTTP requests to it.
// The blockchain reader is not needed for these tests, so we give it an empty stand-in.
export async function startServer() {
  const app = createApp({ reader: {} });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}/api`;
}

// Stops the back end and closes the database connections.
export async function stopServer() {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
}

// Sends one request to the back end and gives back { status, body, headers }.
//   body    : an object, sent as JSON
//   token   : the login token, sent in the "Authorization" header
//   rawBody : text sent as it is (to test broken JSON)
//   headers : extra headers
export async function request(method, path, { body, token, rawBody, headers = {} } = {}) {
  const allHeaders = { ...headers };
  let payload;

  if (rawBody !== undefined) {
    allHeaders['content-type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    allHeaders['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (token) {
    allHeaders.authorization = `Bearer ${token}`;
  }

  const response = await fetch(baseUrl + path, { method, headers: allHeaders, body: payload });

  // Some answers (like "204 done") have no body at all.
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed, headers: response.headers };
}

let counter = 0;

// An email nobody used before, so tests never get in each other's way.
export function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

export const GOOD_PASSWORD = 'GoodPassw0rd!';

// Reads the 6-digit code from the (fake) email in the dev mailbox.
async function readVerificationCode(email) {
  const answer = await request('GET', `/dev/mailbox?email=${encodeURIComponent(email)}`);
  const message = answer.body.find((m) => /\b\d{6}\b/.test(m.body));
  return message.body.match(/\b(\d{6})\b/)[1];
}

// Creates a new account the way a person would: sign up, read the code from the mailbox, enter the code.
// Gives back { email, password, token, user, id }.
export async function createAccount(name = 'Test Person') {
  const email = uniqueEmail('account');
  const password = GOOD_PASSWORD;

  await request('POST', '/auth/signup', { body: { name, email, password } });
  const code = await readVerificationCode(email);
  const verified = await request('POST', '/auth/verify-email', { body: { email, code } });

  return { email, password, token: verified.body.token, user: verified.body.user, id: verified.body.user.id };
}

// Creates a project. The person who creates it becomes its Project Manager.
export async function createProject(token, name = 'Test Project') {
  const answer = await request('POST', '/projects', { token, body: { name } });
  return answer.body;
}

// Adds a backlog item and gives back the item.
export async function createItem(token, projectId, title = 'An item', storyPoints = 3) {
  const answer = await request('POST', `/projects/${projectId}/items`, { token, body: { title, storyPoints } });
  return answer.body;
}

// The Project Manager invites a new person and the person accepts. Gives back the new team member's login details.
export async function addTeamMember(managerToken, projectId, name = 'Team Member') {
  const email = uniqueEmail('member');
  const invitation = await request('POST', `/projects/${projectId}/invitations`, { token: managerToken, body: { name, email } });
  const inviteToken = invitation.body.inviteUrl.split('token=')[1];
  const accepted = await request('POST', `/invitations/${inviteToken}/accept`, { body: { password: GOOD_PASSWORD } });
  return { email, password: GOOD_PASSWORD, token: accepted.body.token, user: accepted.body.user, id: accepted.body.user.id };
}
