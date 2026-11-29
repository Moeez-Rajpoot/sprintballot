// Full system workflow test: what happens when too few people vote (the quorum is missed).
// Everything is real: the back end, the database and the blockchain with the contract.

import {
  startServer, stopServer, request, chain, wallet, send, refusedWith,
  createManagerAccount, createShopProject, createTeam,
  createProposalInBackend, createOnChain, sync,
} from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

describe('a proposal that misses its quorum', () => {
  it('cannot be finalised, can be marked as failed, makes no sprint plan and stays out of the history', async () => {
    // Setup: a team of 5 voters, and a proposal with quorum 4
    const manager = await createManagerAccount();
    const setup = await createShopProject(manager.token);
    const team = await createTeam(manager, setup.project.id);
    const { registration, login, search } = setup.items;
    let proposal = (await createProposalInBackend(manager.token, setup, [registration, login, search], { quorum: 4, maxSelections: 2, title: 'Will fail' })).body;

    // Put it on the chain and open it
    const createTx = await createOnChain(proposal);
    proposal = (await sync(manager.token, proposal.id, createTx)).body;
    const onchainId = proposal.onchainId;
    await send(wallet(0), 'openProposal', [onchainId]);

    // Only ONE person votes (quorum 4 needs four). Then the time is over and it is closed.
    await send(team[0].wallet, 'vote', [onchainId, [0, 1]]);
    await chain.fastForward(100000);
    await send(wallet(0), 'closeProposal', [onchainId]);
    proposal = (await sync(manager.token, proposal.id)).body;
    expect(proposal.status).toBe('CLOSED');
    expect(proposal.ballots).toBe(1);

    // Finalising is refused by the blockchain, and marking as failed works
    expect(await refusedWith(() => send(wallet(0), 'finalise', [onchainId]))).toBe('QuorumNotMet');
    await send(wallet(0), 'markFailed', [onchainId]);
    proposal = (await sync(manager.token, proposal.id)).body;

    // FAILED, no decision, and not in the history
    expect(proposal.status).toBe('FAILED');
    expect(proposal.decision).toBe(null);
    const decision = await request('GET', `/proposals/${proposal.id}/decision`, { token: manager.token });
    expect(decision.status).toBe(404);
    const history = await request('GET', `/projects/${setup.project.id}/history`, { token: manager.token });
    expect(history.body).toEqual([]);
  });
});
