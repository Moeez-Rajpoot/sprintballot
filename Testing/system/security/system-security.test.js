// Full system security tests: the back end, the database and the blockchain protecting each other.
// The questions: can somebody link a wallet that is not theirs? Can they vote without being allowed?
// Can the database be tricked into mixing up its records with the blockchain?

import {
  startServer, stopServer, request, wallet, send, refusedWith, chain,
  createManagerAccount, createShopProject, createTeam, inviteAndAccept, linkWallet,
  createProposalInBackend, createOnChain, sync,
} from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

// A manager with the shop project, a team of four, and a proposal that is created in the back end only.
async function prepare() {
  const manager = await createManagerAccount();
  const setup = await createShopProject(manager.token);
  const team = await createTeam(manager, setup.project.id);
  const { registration, login, search } = setup.items;
  const proposal = (await createProposalInBackend(manager.token, setup, [registration, login, search], { quorum: 2, maxSelections: 2 })).body;
  return { manager, setup, team, proposal };
}

// The settings of a proposal as the contract wants them, so a test can create a proposal on the chain by hand.
function chainArguments(proposal, quorum) {
  const candidates = [...proposal.candidates].sort((a, b) => a.position - b.position);
  return [
    candidates.map((c) => c.itemRef),
    proposal.voters.map((v) => v.walletAddress),
    proposal.maxSelections,
    Math.floor(Date.parse(proposal.startTime) / 1000),
    Math.floor(Date.parse(proposal.endTime) / 1000),
    quorum,
  ];
}

describe('system security', () => {
  it('only links a blockchain account to a person who really owns it', async () => {
    const { manager, setup } = await prepare();
    const member = await inviteAndAccept(manager.token, setup.project.id, 'Impostor');
    const nonce = await request('GET', '/me/wallet-nonce', { token: member.token });

    // A person claims account #6, but signs the message with account #7
    const wrongSigner = await wallet(7).signMessage(nonce.body.message);
    const wrong = await request('PUT', '/me/wallet', { token: member.token, body: { address: wallet(6).address, signature: wrongSigner } });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_SIGNATURE');

    // A made-up address and signature
    const madeUp = await request('PUT', '/me/wallet', { token: member.token, body: { address: '0x1234', signature: '0xabcd' } });
    expect(madeUp.status).toBe(400);

    // A good signature works once, but the same signature cannot be used again (no replay).
    // (Every try uses up the one-time message, so we ask for a fresh one first.)
    const freshNonce = await request('GET', '/me/wallet-nonce', { token: member.token });
    const signature = await wallet(8).signMessage(freshNonce.body.message);
    const body = { address: wallet(8).address, signature };
    expect((await request('PUT', '/me/wallet', { token: member.token, body })).status).toBe(200);
    expect((await request('PUT', '/me/wallet', { token: member.token, body })).status).toBe(400);

    // A team member must never get account #0 (the manager of the contract), even with a good signature
    const greedy = await inviteAndAccept(manager.token, setup.project.id, 'Greedy');
    expect((await linkWallet(greedy.token, wallet(0))).status).toBe(403);
  });

  it('lets the blockchain refuse people the back end did not allow', async () => {
    const { manager, setup, team, proposal } = await prepare();

    // A member without a linked wallet is never on the voter list
    const unlinked = await inviteAndAccept(manager.token, setup.project.id, 'No Wallet');
    const later = (await createProposalInBackend(manager.token, setup, [setup.items.registration, setup.items.login], { quorum: 1, maxSelections: 1, title: 'Later' })).body;
    expect(later.voters.map((v) => v.userId)).not.toContain(unlinked.id);

    // A team member cannot create or open a proposal on the blockchain
    expect(await refusedWith(() => send(team[0].wallet, 'createProposal', chainArguments(proposal, 1)))).toBe('NotProjectManager');
    expect(await refusedWith(() => send(team[0].wallet, 'openProposal', [1]))).toBe('NotProjectManager');

    // An account that is not on the voter list cannot vote (account #12 is nobody in this project)
    const tx = await createOnChain(proposal);
    const onchainId = (await sync(manager.token, proposal.id, tx)).body.onchainId;
    await send(wallet(0), 'openProposal', [onchainId]);
    expect(await refusedWith(() => send(wallet(12), 'vote', [onchainId, [0]]))).toBe('NotEligible');
  });

  it('only believes the real blockchain when it links a proposal to a transaction', async () => {
    const { manager, setup, proposal } = await prepare();
    const second = (await createProposalInBackend(manager.token, setup, [setup.items.registration, setup.items.login, setup.items.search], { quorum: 2, maxSelections: 2 })).body;

    // A transaction that does not exist, and a text that is not a hash
    const fake = await sync(manager.token, proposal.id, '0x' + 'ab'.repeat(32));
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe('TX_NOT_FOUND');
    expect((await sync(manager.token, proposal.id, 'not-a-hash')).status).toBe(400);

    // A real transaction on the chain that did not create a proposal (an "open" transaction)
    const createTx = await createOnChain(proposal);
    const onchainId = (await sync(manager.token, proposal.id, createTx)).body.onchainId;
    const openTx = await send(wallet(0), 'openProposal', [onchainId]);
    const notCreate = await sync(manager.token, second.id, openTx);
    expect(notCreate.status).toBe(400);
    expect(notCreate.body.error.code).toBe('NOT_A_CREATE_TRANSACTION');

    // One blockchain proposal belongs to one database proposal only
    const taken = await sync(manager.token, second.id, createTx);
    expect(taken.status).toBe(409);

    // The second proposal is still not linked to the chain
    const stored = await request('GET', `/proposals/${second.id}`, { token: manager.token });
    expect(stored.body.onchainId).toBe(null);
  });

  it('refuses a chain proposal that does not match the database, and refuses the wrong people to sync', async () => {
    const { manager, team, proposal, setup } = await prepare();

    // The database says quorum 2. Somebody creates a proposal on the chain with the same items, but quorum 1.
    const tamperedTx = await send(wallet(0), 'createProposal', chainArguments(proposal, 1));
    const mismatch = await sync(manager.token, proposal.id, tamperedTx);
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('CHAIN_MISMATCH');

    // A stranger gets 404 (as if it did not exist), and a person who is not logged in gets 401
    const stranger = await createManagerAccount('Stranger');
    expect((await sync(stranger.token, proposal.id)).status).toBe(404);
    expect((await request('POST', `/proposals/${proposal.id}/sync`, { body: {} })).status).toBe(401);

    // A team member may sync, but it only reads the chain (no new block), and cannot create proposals
    const before = await chain.provider.getBlockNumber();
    expect((await sync(team[0].token, proposal.id)).status).toBe(200);
    expect(await chain.provider.getBlockNumber()).toBe(before);
    const create = await createProposalInBackend(team[0].token, setup, [setup.items.registration, setup.items.login]);
    expect(create.status).toBe(403);
  });
});
