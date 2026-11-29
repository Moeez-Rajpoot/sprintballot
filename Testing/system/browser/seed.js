// Prepares the people and the project for the browser tests. It talks to the real back end with plain requests,
// so the browser tests can start at the interesting part (logging in and using the screens).

import { HDNodeWallet } from 'ethers';

export const API = 'http://localhost:4200/api';
export const PASSWORD = 'GoodPassw0rd!';

// The test accounts of the pretend blockchain. They come from a public test phrase and hold no real value.
export function devWallet(index) {
  const phrase = 'test test test test test test test test test test test junk';
  return HDNodeWallet.fromPhrase(phrase, '', `m/44'/60'/0'/0/${index}`);
}

// Sends one request to the back end. Gives back { status, body }.
async function call(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

// Normal looking addresses, so the screenshots look like a real team. This is safe because the test database
// is emptied at the start of every run and this seed runs only once per run.
const MANAGER_EMAIL = 'moeez@gmail.com';
function memberEmail(name) {
  return `${name.toLowerCase()}@gmail.com`;
}

// Links a blockchain account to a person (the person signs a one-time message with the account).
async function linkWallet(token, wallet) {
  const nonce = await call('GET', '/me/wallet-nonce', { token });
  const signature = await wallet.signMessage(nonce.body.message);
  await call('PUT', '/me/wallet', { token, body: { address: wallet.address, signature } });
}

// Creates the Project Manager, the shop project with six items and a sprint, and four team members. Everybody has a wallet linked.
// Gives back { manager: { email, token }, project, members: [{ name, email }] }.
export async function seedShop() {
  // The Project Manager signs up and confirms the email with the code from the (fake) mailbox.
  const managerEmail = MANAGER_EMAIL;
  await call('POST', '/auth/signup', { body: { name: 'Moeez', email: managerEmail, password: PASSWORD } });
  const mailbox = await call('GET', `/dev/mailbox?email=${encodeURIComponent(managerEmail)}`);
  const code = mailbox.body[0].body.match(/\b(\d{6})\b/)[1];
  const verified = await call('POST', '/auth/verify-email', { body: { email: managerEmail, code } });
  const token = verified.body.token;
  await linkWallet(token, devWallet(0));

  // The project, the six items and their dependencies, and the sprint.
  const project = (await call('POST', '/projects', { token, body: { name: 'E-Commerce Application' } })).body;
  async function addItem(title, storyPoints) {
    return (await call('POST', `/projects/${project.id}/items`, { token, body: { title, storyPoints } })).body;
  }
  const registration = await addItem('User Registration', 3);
  const login = await addItem('Login', 5);
  await addItem('Product Search', 5);
  const cart = await addItem('Shopping Cart', 8);
  const payment = await addItem('Payment', 8);
  await addItem('Notifications', 3);
  await call('PUT', `/items/${login.id}/dependencies`, { token, body: { dependsOn: [registration.id] } });
  await call('PUT', `/items/${cart.id}/dependencies`, { token, body: { dependsOn: [login.id] } });
  await call('PUT', `/items/${payment.id}/dependencies`, { token, body: { dependsOn: [cart.id, login.id, registration.id] } });
  await call('POST', `/projects/${project.id}/sprints`, { token, body: { name: 'Sprint 1', capacity: 20 } });

  // Four team members: invited, they accept, and each links a blockchain account (#1 to #4).
  const members = [];
  const names = ['Arjun', 'Ridam', 'Amrit', 'Saeed'];
  for (let i = 0; i < names.length; i++) {
    const email = memberEmail(names[i]);
    const invitation = await call('POST', `/projects/${project.id}/invitations`, { token, body: { name: names[i], email } });
    const inviteToken = invitation.body.inviteUrl.split('token=')[1];
    const accepted = await call('POST', `/invitations/${inviteToken}/accept`, { body: { password: PASSWORD } });
    await linkWallet(accepted.body.token, devWallet(i + 1));
    members.push({ name: names[i], email });
  }

  return { manager: { email: managerEmail, token }, project, members };
}
