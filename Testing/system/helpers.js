// Shared helpers for the full system tests, so every test stays short and easy to read.
// They let a test act like a person: sign up, link a wallet, create a proposal, vote, and so on,
// using the real back end, the real database and the real blockchain.

import fs from 'node:fs';
import { Contract, HDNodeWallet, Interface, JsonRpcProvider } from 'ethers';
import { CHAIN_FILE, RPC_URL } from './env.js';
import { createApp } from '../../backend/src/app';
import { closePool } from '../../backend/src/db';

export const PASSWORD = 'GoodPassw0rd!';

// ---------------------------------------------------------------------------
// The back end
// ---------------------------------------------------------------------------

let server = null;
let baseUrl = '';

// Starts the real back end, connected to the real (test) blockchain and database.
export async function startServer() {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}/api`;
}

export async function stopServer() {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
  chain.provider.destroy();
}

// Sends one request to the back end. Gives back { status, body }.
export async function request(method, path, { body, token } = {}) {
  const headers = {};
  let payload;
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  const response = await fetch(baseUrl + path, { method, headers, body: payload });
  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}

// ---------------------------------------------------------------------------
// The blockchain
// ---------------------------------------------------------------------------

const chainInfo = JSON.parse(fs.readFileSync(CHAIN_FILE, 'utf8'));
const contractInterface = new Interface(chainInfo.abi);
const provider = new JsonRpcProvider(RPC_URL, undefined, { staticNetwork: true, cacheTimeout: -1 });

// The test accounts of the pretend blockchain. They come from a public test phrase and hold no real value.
const accounts = new Map();
export function wallet(index) {
  if (!accounts.has(index)) {
    const phrase = 'test test test test test test test test test test test junk';
    accounts.set(index, HDNodeWallet.fromPhrase(phrase, '', `m/44'/60'/0'/0/${index}`).connect(provider));
  }
  return accounts.get(index);
}

export const chain = {
  provider,
  address: chainInfo.address,
  // The contract, as seen by one wallet (the wallet signs everything it sends).
  contractFor(w) {
    return new Contract(chainInfo.address, chainInfo.abi, w);
  },
  // The time on the blockchain, in seconds. (It can be ahead of the real clock after a fast-forward.)
  async now() {
    return (await provider.getBlock('latest')).timestamp;
  },
  // Moves the clock of the blockchain forward.
  async fastForward(seconds) {
    await provider.send('evm_increaseTime', [seconds]);
    await provider.send('evm_mine', []);
  },
};

// Sends a transaction to the contract and waits until it is confirmed. Gives back the transaction hash.
export async function send(w, method, args) {
  const transaction = await chain.contractFor(w)[method](...args);
  await transaction.wait();
  return transaction.hash;
}

// The name of the contract error inside an error, for example "NotEligible". Gives back null if there is none.
export function revertName(err) {
  if (err && err.revert && err.revert.name) {
    return err.revert.name;
  }

  // The blockchain sends the error as a short code (the first 4 bytes). The contract's description (ABI) tells us its name.
  if (err && typeof err.data === 'string' && err.data.startsWith('0x')) {
    const decoded = contractInterface.parseError(err.data);
    if (decoded) {
      return decoded.name;
    }
  }
  const match = String(err && err.message).match(/\b(NotProjectManager|ProposalNotFound|InvalidState|InvalidParameters|NotEligible|AlreadyVoted|OutsideVotingWindow|TooManySelections|InvalidSelection|DuplicateSelection|VotingStillOpen|QuorumNotMet|QuorumMet)\b/);
  if (match) {
    return match[1];
  }
  return null;
}

// Runs a blockchain action that should be refused, and gives back the name of the error.
export async function refusedWith(action) {
  try {
    await action();
  } catch (err) {
    return revertName(err) || `unknown error: ${err.message}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

let counter = 0;
export function uniqueEmail(prefix) {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

// Creates an account like a person would: sign up, read the 6-digit code from the (fake) mailbox, enter the code.
export async function createManagerAccount(name = 'Project Manager') {
  const email = uniqueEmail('manager');
  await request('POST', '/auth/signup', { body: { name, email, password: PASSWORD } });
  const mailbox = await request('GET', `/dev/mailbox?email=${encodeURIComponent(email)}`);
  const code = mailbox.body[0].body.match(/\b(\d{6})\b/)[1];
  const verified = await request('POST', '/auth/verify-email', { body: { email, code } });
  return { email, token: verified.body.token, id: verified.body.user.id, name };
}

// The Project Manager invites a person, and the person accepts and chooses a password.
export async function inviteAndAccept(managerToken, projectId, name) {
  const email = uniqueEmail('member');
  const invitation = await request('POST', `/projects/${projectId}/invitations`, { token: managerToken, body: { name, email } });
  const inviteToken = invitation.body.inviteUrl.split('token=')[1];
  const accepted = await request('POST', `/invitations/${inviteToken}/accept`, { body: { password: PASSWORD } });
  return { email, token: accepted.body.token, id: accepted.body.user.id, name };
}

// Links a blockchain account to a person: the person signs a one-time message with the account.
// Gives back the answer of the back end.
export async function linkWallet(token, w) {
  const nonce = await request('GET', '/me/wallet-nonce', { token });
  const signature = await w.signMessage(nonce.body.message);
  return request('PUT', '/me/wallet', { token, body: { address: w.address, signature } });
}

// ---------------------------------------------------------------------------
// A project with a backlog, like the one in the demo
// ---------------------------------------------------------------------------

// Creates the "E-Commerce Application" project of the demo with its six items and Sprint 1 (capacity 20).
// Gives back { project, items, sprint } where items is { registration, login, search, cart, payment, notifications }.
export async function createShopProject(managerToken) {
  const project = (await request('POST', '/projects', { token: managerToken, body: { name: 'E-Commerce Application' } })).body;

  async function addItem(title, storyPoints) {
    return (await request('POST', `/projects/${project.id}/items`, { token: managerToken, body: { title, storyPoints } })).body;
  }
  async function dependsOn(item, others) {
    await request('PUT', `/items/${item.id}/dependencies`, { token: managerToken, body: { dependsOn: others.map((o) => o.id) } });
  }

  const registration = await addItem('User Registration', 3);
  const login = await addItem('Login', 5);
  const search = await addItem('Product Search', 5);
  const cart = await addItem('Shopping Cart', 8);
  const payment = await addItem('Payment', 8);
  const notifications = await addItem('Notifications', 3);
  await dependsOn(login, [registration]);
  await dependsOn(cart, [login]);
  await dependsOn(payment, [cart, login, registration]);

  const sprint = (await request('POST', `/projects/${project.id}/sprints`, { token: managerToken, body: { name: 'Sprint 1', capacity: 20 } })).body;

  return { project, sprint, items: { registration, login, search, cart, payment, notifications } };
}

// A team for the project: the Project Manager (blockchain account #0) and four team members (accounts #1 to #4).
// Everybody links their account. Gives back the list of the four members, each { name, token, id, wallet }.
export async function createTeam(manager, projectId) {
  await linkWallet(manager.token, wallet(0));

  const members = [];
  const names = ['Arjun', 'Ridam', 'Amrit', 'Saeed'];
  for (let i = 0; i < names.length; i++) {
    const member = await inviteAndAccept(manager.token, projectId, names[i]);
    member.wallet = wallet(i + 1);
    await linkWallet(member.token, member.wallet);
    members.push(member);
  }
  return members;
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

// The Project Manager creates a proposal in the back end (it is not on the blockchain yet).
// Voting starts now and ends one hour after the CURRENT BLOCKCHAIN TIME.
export async function createProposalInBackend(managerToken, setup, itemsInOrder, { quorum = 4, maxSelections = 3, title = 'Sprint 1 proposal' } = {}) {
  const startTime = new Date(Date.now() - 5000).toISOString();
  const endTime = new Date(((await chain.now()) + 3600) * 1000).toISOString();

  return request('POST', `/projects/${setup.project.id}/proposals`, {
    token: managerToken,
    body: {
      title,
      sprintId: setup.sprint.id,
      itemIds: itemsInOrder.map((item) => item.id),
      maxSelections,
      quorum,
      startTime,
      endTime,
    },
  });
}

// What the front end does when the Project Manager presses "Create on chain": it sends the transaction
// from the Project Manager's account, using the settings the back end saved. Gives back the transaction hash.
export async function createOnChain(proposal) {
  const candidates = [...proposal.candidates].sort((a, b) => a.position - b.position);
  return send(wallet(0), 'createProposal', [
    candidates.map((c) => c.itemRef),
    proposal.voters.map((v) => v.walletAddress),
    proposal.maxSelections,
    Math.floor(Date.parse(proposal.startTime) / 1000),
    Math.floor(Date.parse(proposal.endTime) / 1000),
    proposal.quorum,
  ]);
}

// Asks the back end to read the proposal from the blockchain and update the database. Gives back the proposal.
export async function sync(token, proposalId, txHash) {
  const body = txHash ? { txHash } : {};
  return request('POST', `/proposals/${proposalId}/sync`, { token, body });
}
