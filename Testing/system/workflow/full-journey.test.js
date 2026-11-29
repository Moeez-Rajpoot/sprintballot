// Full system workflow test: the whole demo walkthrough of the README, for real.
//
// Everything is real: the back end, the database, a blockchain node with the smart contract on it.
// Only the browser is missing: where a person would press a button, the test does the same thing
// (sends the request to the back end, or the transaction to the blockchain).
//
// The four parts run one after the other, and each part uses what the earlier parts made.

import { computeResultHash } from '../../../backend/src/chain/resultHash';
import {
  startServer, stopServer, request, chain, wallet, send, refusedWith,
  createManagerAccount, createShopProject, createTeam,
  createProposalInBackend, createOnChain, sync,
} from '../helpers.js';

// What the parts share.
let manager;      // the Project Manager (login)
let setup;        // { project, sprint, items }
let team;         // the four team members
let proposal;     // the proposal (it changes as it moves along)
let onchainId;    // the number of the proposal on the blockchain

beforeAll(startServer);
afterAll(stopServer);

describe('the full journey: from a new account to a finished sprint plan', () => {
  it('part 1: the Project Manager sets up the project, the backlog and the team, and creates the proposal', async () => {
    // Sign up, confirm the email, and see an empty dashboard
    manager = await createManagerAccount('Moeez');
    const me = await request('GET', '/me', { token: manager.token });
    expect(me.body.projects).toEqual([]);

    // Create the project with its backlog (6 items, Payment needs the Cart, Login and Registration) and a sprint
    setup = await createShopProject(manager.token);
    const items = await request('GET', `/projects/${setup.project.id}/items`, { token: manager.token });
    expect(items.body.length).toBe(6);
    expect(items.body.find((i) => i.title === 'Payment').dependsOn.length).toBe(3);

    // Four team members are invited, join, and everybody links a blockchain account
    team = await createTeam(manager, setup.project.id);
    const members = await request('GET', `/projects/${setup.project.id}/members`, { token: manager.token });
    expect(members.body.length).toBe(5); // 1 manager + 4 team members
    expect(members.body.every((m) => m.walletAddress)).toBe(true);

    // The proposal is saved in the database, not on the chain yet. The order of the items breaks ties.
    const { registration, login, search, cart, payment, notifications } = setup.items;
    const answer = await createProposalInBackend(manager.token, setup, [registration, login, search, cart, payment, notifications], { quorum: 4, maxSelections: 3 });
    proposal = answer.body;
    expect(answer.status).toBe(201);
    expect(proposal.status).toBe('DRAFT_DB');
    expect(proposal.onchainId).toBe(null);
    expect(proposal.voters.length).toBe(5); // everybody with a wallet is a voter
  });

  it('part 2: the proposal goes on the blockchain, is opened, and the four team members vote', async () => {
    // "Create on chain" puts it on the blockchain, and the back end links it
    const createTxHash = await createOnChain(proposal);
    const created = await sync(manager.token, proposal.id, createTxHash);
    proposal = created.body;
    onchainId = proposal.onchainId;
    expect(proposal.status).toBe('DRAFT');
    expect(onchainId).toBeGreaterThan(0);

    // "Open voting"
    await send(wallet(0), 'openProposal', [onchainId]);
    proposal = (await sync(manager.token, proposal.id)).body;
    expect(proposal.status).toBe('OPEN');

    // The four team members vote, each with their own blockchain account and 3 picks
    const candidates = [...proposal.candidates].sort((a, b) => a.position - b.position);
    const position = (item) => candidates.find((c) => c.itemId === item.id).position;
    const { login, search, cart, payment, notifications } = setup.items;
    await send(team[0].wallet, 'vote', [onchainId, [position(login), position(search), position(payment)]]); // Arjun
    await send(team[1].wallet, 'vote', [onchainId, [position(login), position(search), position(cart)]]); // Ridam
    await send(team[2].wallet, 'vote', [onchainId, [position(login), position(payment), position(cart)]]); // Amrit
    await send(team[3].wallet, 'vote', [onchainId, [position(search), position(payment), position(notifications)]]); // Saeed

    // The back end sees 4 ballots and knows who voted. The counts stay hidden while voting is open.
    proposal = (await sync(manager.token, proposal.id)).body;
    expect(proposal.ballots).toBe(4);
    expect(proposal.voters.filter((v) => v.hasVoted).length).toBe(4);
    expect(proposal.counts).toBe(null);

    // Voting twice and closing too early are both refused by the blockchain
    expect(await refusedWith(() => send(team[0].wallet, 'vote', [onchainId, [0]]))).toBe('AlreadyVoted');
    expect(await refusedWith(() => send(wallet(0), 'closeProposal', [onchainId]))).toBe('VotingStillOpen');
  });

  it('part 3: after the end time the voting is closed and finalised, and the sprint plan is built', async () => {
    // The "Fast-forward" button of the dev tools: move the clock of the blockchain forward.
    await chain.fastForward(100000);
    await send(wallet(0), 'closeProposal', [onchainId]);
    proposal = (await sync(manager.token, proposal.id)).body;
    expect(proposal.status).toBe('CLOSED');
    expect(proposal.counts).toEqual([0, 3, 3, 2, 3, 1]); // Registration, Login, Search, Cart, Payment, Notifications

    const finaliseTxHash = await send(wallet(0), 'finalise', [onchainId]);
    proposal = (await sync(manager.token, proposal.id)).body;
    const decision = proposal.decision;
    expect(proposal.status).toBe('FINALISED');

    // The build order: Registration first (Login needs it), then Login, Product Search, Notifications.
    expect(decision.selected.map((s) => s.title)).toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(decision.totalPoints).toBe(16);
    expect(decision.selected[0].reason).toBe('REQUIRED_BY_OTHER'); // Registration got no votes itself

    // Payment and the Shopping Cart do not fit
    expect(decision.skipped.map((s) => s.title).sort()).toEqual(['Payment', 'Shopping Cart']);

    // The decision is tied to the blockchain: its result hash is the one the contract stored.
    const onChain = await chain.contractFor(wallet(0)).getResult(onchainId);
    expect(decision.resultHash).toBe(onChain.resultHash);
    const candidates = [...proposal.candidates].sort((a, b) => a.position - b.position);
    const recomputed = computeResultHash(onchainId, candidates.map((c) => c.itemRef), proposal.counts, proposal.ballots);
    expect(recomputed.toLowerCase()).toBe(decision.resultHash.toLowerCase());
    expect(decision.finalTxHash.toLowerCase()).toBe(finaliseTxHash.toLowerCase());
  });

  it('part 4: the history shows the decision, and a finished proposal and its project cannot be changed or deleted', async () => {
    // The history shows the finished decision to every member
    const asManager = await request('GET', `/projects/${setup.project.id}/history`, { token: manager.token });
    const asMember = await request('GET', `/projects/${setup.project.id}/history`, { token: team[0].token });
    expect(asManager.body.map((p) => p.id)).toEqual([proposal.id]);
    expect(asMember.body.length).toBe(1);

    // A finished proposal cannot be changed any more
    expect(await refusedWith(() => send(wallet(0), 'finalise', [onchainId]))).toBe('InvalidState');
    expect(await refusedWith(() => send(team[0].wallet, 'vote', [onchainId, [1]]))).toBe('InvalidState');

    // A project with a proposal on the blockchain cannot be deleted (the blockchain keeps its records)
    const deleted = await request('DELETE', `/projects/${setup.project.id}`, { token: manager.token });
    expect(deleted.status).toBe(409);
    expect(deleted.body.error.code).toBe('PROJECT_ON_CHAIN');
  });
});
