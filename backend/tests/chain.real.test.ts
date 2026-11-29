// End-to-end check against a REAL Hardhat node and the REAL compiled contract.
// The test starts its own private node (a free port, so it cannot disturb a node you are using on 8545),
// deploys the contract from ../contracts/artifacts, plays the roles of the Project Manager and the
// team members (the back end itself only reads), and checks that /sync gives the expected result.
// It is skipped automatically when the contracts package has not been installed and compiled.
import { ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ContractFactory, HDNodeWallet, JsonRpcProvider, Contract } from 'ethers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GOVERNANCE_ABI } from '../src/chain/governanceAbi';
import { createChainReader } from '../src/chain/governanceReader';
import { seed } from '../src/seed';
import { bearer, createProposal, login, makeApp, proposalBody, request, resetData, shutdown } from './helpers/world';

const here = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(here, '../../contracts');
const artifactFile = path.join(contractsDir, 'artifacts/contracts/BacklogGovernance.sol/BacklogGovernance.json');
// Started through node itself, because the .bin/hardhat script cannot be spawned on Windows.
const hardhatCli = path.join(contractsDir, 'node_modules/hardhat/internal/cli/cli.js');
const available = existsSync(artifactFile) && existsSync(hardhatCli);

// A free port is picked at run time, so this never clashes with a node that is already running.
let PORT = 0;
let RPC = '';
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}
const MNEMONIC = 'test test test test test test test test test test test junk'; // public Hardhat test phrase
const account = (i: number) => HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`);

let node: ChildProcess | null = null;
let provider: JsonRpcProvider;
let address: string;

async function waitForNode() {
  for (let i = 0; i < 80; i++) {
    try {
      await new JsonRpcProvider(RPC, 31337, { staticNetwork: true }).getBlockNumber();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error('Hardhat node did not start');
}

describe.skipIf(!available)('sync against a real Hardhat node and the compiled contract', () => {
  beforeAll(async () => {
    PORT = await freePort();
    RPC = `http://127.0.0.1:${PORT}`;
    node = spawn(process.execPath, [hardhatCli, 'node', '--hostname', '127.0.0.1', '--port', String(PORT)], { cwd: contractsDir, stdio: 'ignore' });
    await waitForNode();
    provider = new JsonRpcProvider(RPC, 31337, { staticNetwork: true, cacheTimeout: -1 });
    const artifact = JSON.parse(readFileSync(artifactFile, 'utf8'));
    const contract = await new ContractFactory(artifact.abi, artifact.bytecode, account(0).connect(provider)).deploy(account(0).address);
    await contract.waitForDeployment();
    address = await contract.getAddress();
    process.env.RPC_URL = RPC;
    process.env.CONTRACT_ADDRESS = address;
    await resetData();
    await seed(); // PM (wallet = account #0) + four team members whose wallets are Hardhat accounts #1..#4
  });

  afterAll(async () => {
    node?.kill('SIGTERM');
    delete process.env.RPC_URL;
    delete process.env.CONTRACT_ADDRESS;
    await shutdown();
  });

  const governance = (signer: HDNodeWallet) => new Contract(address, GOVERNANCE_ABI, signer.connect(provider));

  async function setup() {
    const app = makeApp(createChainReader());
    const pmToken = await login(app, 'moeez@example.com');
    const projectId = (await request(app).get('/api/projects').set(bearer(pmToken))).body[0].id;
    const items = (await request(app).get(`/api/projects/${projectId}/items`).set(bearer(pmToken))).body;
    const sprintId = (await request(app).get(`/api/projects/${projectId}/sprints`).set(bearer(pmToken))).body[0].id;
    const order = ['User Registration', 'Login', 'Product Search', 'Shopping Cart', 'Payment', 'Notifications'].map(
      (t) => items.find((i: any) => i.title === t).id,
    );
    const latest = (await provider.getBlock('latest'))!.timestamp;
    const create = async (extra: Record<string, unknown>) => {
      const body = proposalBody(sprintId, order, {
        maxSelections: 3,
        quorum: 3,
        startTime: new Date(latest * 1000).toISOString(),
        endTime: new Date((latest + 3600) * 1000).toISOString(),
        ...extra,
      });
      return (await createProposal(app, pmToken, projectId, body)).body;
    };
    const sendCreate = async (p: any, quorumOnChain = p.quorum) => {
      const tx = await governance(account(0)).createProposal(
        p.candidates.map((c: any) => c.itemRef),
        p.voters.map((v: any) => v.walletAddress),
        p.maxSelections,
        Math.floor(Date.parse(p.startTime) / 1000),
        Math.floor(Date.parse(p.endTime) / 1000),
        quorumOnChain,
      );
      return (await tx.wait())!.hash as string;
    };
    const sync = (token: string, id: string, body: object = {}) => request(app).post(`/api/proposals/${id}/sync`).set(bearer(token)).send(body);
    return { app, pmToken, projectId, items, order, create, sendCreate, sync };
  }

  it('full flow: create, open, vote, close, finalise -> decision matches the example and the chain', async () => {
    const t = await setup();
    const p = await t.create({});
    const createTx = await t.sendCreate(p);

    const linked = await t.sync(t.pmToken, p.id, { txHash: createTx });
    expect(linked.status).toBe(200);
    expect(linked.body).toMatchObject({ status: 'DRAFT', onchainId: 1, createTxHash: createTx, contractAddress: address });

    await (await governance(account(0)).openProposal(1)).wait();
    expect((await t.sync(t.pmToken, p.id)).body.status).toBe('OPEN');

    // The four team members are accounts #1..#4. Positions: 0 registration, 1 login, 2 search, 3 cart, 4 payment, 5 notifications.
    const ballots: number[][] = [[1, 2, 4], [1, 2, 4], [1, 2, 3], [4, 3, 5]];
    for (const [i, selections] of ballots.entries()) await (await governance(account(i + 1)).vote(1, selections)).wait();
    // The Project Manager (account #0) is a voter too, and votes for Login.
    await (await governance(account(0)).vote(1, [1])).wait();

    const open = await t.sync(t.pmToken, p.id);
    expect(open.body.ballots).toBe(5);
    expect(open.body.voters).toHaveLength(5);
    expect(open.body.counts).toBeNull();
    expect(open.body.voters.every((v: any) => v.hasVoted)).toBe(true);

    await provider.send('evm_increaseTime', [3700]);
    await provider.send('evm_mine', []);
    await (await governance(account(0)).closeProposal(1)).wait();
    const closed = await t.sync(t.pmToken, p.id);
    expect(closed.body.status).toBe('CLOSED');
    expect(closed.body.counts).toEqual([0, 4, 3, 2, 3, 1]); // the PM's vote adds one to Login

    const finaliseTx = await (await governance(account(0)).finalise(1)).wait();
    const done = await t.sync(t.pmToken, p.id);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('FINALISED');

    const d = done.body.decision;
    const title = (id: string) => t.items.find((i: any) => i.id === id).title;
    expect(d.ranking.map((r: any) => title(r.itemId))).toEqual(['Login', 'Product Search', 'Payment', 'Shopping Cart', 'Notifications', 'User Registration']);
    expect(d.selected.map((s: any) => title(s.itemId))).toEqual(['User Registration', 'Login', 'Product Search', 'Notifications']);
    expect(d.totalPoints).toBe(16);
    expect(d.skipped.map((s: any) => [title(s.itemId), s.reason]).sort()).toEqual([['Payment', 'DOES_NOT_FIT'], ['Shopping Cart', 'DOES_NOT_FIT']]);

    // Linked to the blockchain record: the same result hash and the real finalise transaction.
    const onChain = await new Contract(address, GOVERNANCE_ABI, provider).getResult(1);
    expect(d.resultHash).toBe(onChain.resultHash);
    expect(d.finalTxHash).toBe(finaliseTx!.hash);
    expect(d.onchainId).toBe(1);

    const history = await request(t.app).get(`/api/projects/${t.projectId}/history`).set(bearer(t.pmToken));
    expect(history.body.map((h: any) => h.id)).toEqual([p.id]);
    expect((await t.sync(t.pmToken, p.id)).body.decision).toEqual(d); // idempotent
  });

  it('a failed quorum on the real chain ends as FAILED', async () => {
    const t = await setup();
    const p = await t.create({ quorum: 5, title: 'Needs everyone' });
    const createTx = await t.sendCreate(p);
    expect((await t.sync(t.pmToken, p.id, { txHash: createTx })).body.onchainId).toBe(2);
    await (await governance(account(0)).openProposal(2)).wait();
    await (await governance(account(1)).vote(2, [0])).wait();
    await provider.send('evm_increaseTime', [7200]);
    await provider.send('evm_mine', []);
    await (await governance(account(0)).closeProposal(2)).wait();
    await (await governance(account(0)).markFailed(2)).wait();
    const res = await t.sync(t.pmToken, p.id);
    expect(res.body).toMatchObject({ status: 'FAILED', ballots: 1, decision: null, counts: [1, 0, 0, 0, 0, 0] });
  });

  it('rejects a chain proposal whose rules differ from the database (real CHAIN_MISMATCH)', async () => {
    const t = await setup();
    const p = await t.create({ quorum: 2, title: 'Mismatch' });
    const createTx = await t.sendCreate(p, 3); // the chain gets quorum 3, the database says 2
    const res = await t.sync(t.pmToken, p.id, { txHash: createTx });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CHAIN_MISMATCH');
  });

  it('returns 502 CHAIN_UNAVAILABLE when the node is not reachable', async () => {
    const t = await setup();
    const p = await t.create({ title: 'Unreachable' });
    const saved = process.env.RPC_URL;
    process.env.RPC_URL = 'http://127.0.0.1:9'; // nothing listens here
    try {
      const app = makeApp(createChainReader()); // a new reader picks up the new URL
      const res = await request(app).post(`/api/proposals/${p.id}/sync`).set(bearer(t.pmToken)).send({ txHash: '0x' + '34'.repeat(32) });
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('CHAIN_UNAVAILABLE');
    } finally {
      process.env.RPC_URL = saved;
    }
  });
});
