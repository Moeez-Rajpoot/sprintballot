// Helpers for talking to a Hardhat node: start one, deploy the contract, move time, read revert names.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  Contract, ContractFactory, HDNodeWallet, Interface, JsonRpcProvider, Mnemonic, Wallet, type ContractTransactionResponse,
} from 'ethers';
import { GOVERNANCE_ABI } from '../../../shared/governanceAbi.ts';
import { ARTIFACT_FILE, CONTRACTS_DIR } from './paths.ts';

export const TEST_RPC_PORT = Number(process.env.SPRINTBALLOT_TEST_RPC_PORT ?? 8546);
export const TEST_RPC_URL = process.env.SPRINTBALLOT_TEST_RPC_URL ?? `http://127.0.0.1:${TEST_RPC_PORT}`;

// The well-known Hardhat accounts (#0 is the Project Manager, #1.. are team members).
const MNEMONIC = Mnemonic.fromPhrase('test test test test test test test test test test test junk');
export function hardhatKey(index: number): string {
  return HDNodeWallet.fromMnemonic(MNEMONIC, `m/44'/60'/0'/0/${index}`).privateKey;
}
export function accounts(provider: JsonRpcProvider, count = 10): Wallet[] {
  return Array.from({ length: count }, (_, i) => new Wallet(hardhatKey(i), provider));
}

export const iface = new Interface(GOVERNANCE_ABI as unknown as string[]);

// ---------- Node ----------

async function rpc(url: string, method: string, params: unknown[] = []): Promise<any> {
  const res = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body: any = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

async function nodeAnswers(url: string): Promise<boolean> {
  try { return (await rpc(url, 'eth_chainId')) === '0x7a69'; } catch { return false; }
}

// Start a fresh Hardhat node (from the contracts folder) unless one already answers on the test port.
export async function startNode(): Promise<() => Promise<void>> {
  if (await nodeAnswers(TEST_RPC_URL)) return async () => {};
  const bin = path.join(CONTRACTS_DIR, 'node_modules', '.bin', 'hardhat');
  if (!fs.existsSync(bin)) throw new Error('contracts/node_modules is missing: run npm install in contracts/ first.');
  const child: ChildProcess = spawn(bin, ['node', '--hostname', '127.0.0.1', '--port', String(TEST_RPC_PORT)], {
    cwd: CONTRACTS_DIR, stdio: 'ignore', detached: true,
  });
  const started = Date.now();
  while (!(await nodeAnswers(TEST_RPC_URL))) {
    if (Date.now() - started > 90_000) { killGroup(child); throw new Error('The test Hardhat node did not start in 90 seconds.'); }
    await new Promise((r) => setTimeout(r, 500));
  }
  return async () => {
    killGroup(child);
    // Wait until the port is really free, so the next test run does not meet a node that is about to die.
    for (let i = 0; i < 40 && (await nodeAnswers(TEST_RPC_URL)); i++) await new Promise((r) => setTimeout(r, 250));
  };
}

function killGroup(child: ChildProcess) {
  try { if (child.pid) process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
}

export function newProvider(): JsonRpcProvider {
  // staticNetwork stops ethers polling the network id; cacheTimeout -1 stops it caching nonces between transactions.
  return new JsonRpcProvider(TEST_RPC_URL, 31337, { staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1 });
}

// ---------- Contract ----------

export function loadArtifact(): { abi: any[]; bytecode: string } {
  if (!fs.existsSync(ARTIFACT_FILE)) {
    throw new Error('Contract artifact not found. Run "npm run compile" in contracts/ first.');
  }
  return JSON.parse(fs.readFileSync(ARTIFACT_FILE, 'utf8'));
}

// Deploy a fresh contract. The ABI comes from shared/governanceAbi.ts, the bytecode from the compiled artifact.
export async function deployGovernance(pm: Wallet): Promise<Contract> {
  const { bytecode } = loadArtifact();
  const factory = new ContractFactory(GOVERNANCE_ABI as unknown as string[], bytecode, pm);
  const contract = await factory.deploy(pm.address);
  await contract.waitForDeployment();
  return contract as unknown as Contract;
}

// ---------- Time ----------

export async function latestTime(provider: JsonRpcProvider): Promise<number> {
  const block = await provider.getBlock('latest');
  return block!.timestamp;
}
export async function setNextTime(provider: JsonRpcProvider, ts: number) {
  await provider.send('evm_setNextBlockTimestamp', [ts]);
}
// Move the chain clock forward by mining one block at exactly `ts`.
export async function mineAt(provider: JsonRpcProvider, ts: number) {
  await provider.send('evm_setNextBlockTimestamp', [ts]);
  await provider.send('evm_mine', []);
}
export async function increaseTime(provider: JsonRpcProvider, seconds: number) {
  await provider.send('evm_increaseTime', [seconds]);
  await provider.send('evm_mine', []);
}

// Run a transaction so that its block gets exactly the timestamp `ts`.
// A fixed gasLimit skips gas estimation, so a rule violation reverts inside the mined block.
export async function sendAt(
  provider: JsonRpcProvider, ts: number, send: (overrides: { gasLimit: number }) => Promise<ContractTransactionResponse>,
) {
  await setNextTime(provider, ts);
  const tx = await send({ gasLimit: 3_000_000 });
  return tx.wait();
}

// ---------- Reverts ----------

const ERROR_NAMES = GOVERNANCE_ABI.filter((l) => l.startsWith('error ')).map((l) => l.slice(6, l.indexOf('(')));

// Find the custom error name inside whatever ethers or Hardhat threw.
export function revertName(error: any): string | null {
  const seen = new Set<any>();
  const texts: string[] = [];
  const hexes: string[] = [];
  const walk = (value: any, depth = 0) => {
    if (value == null || depth > 6 || seen.has(value)) return;
    if (typeof value === 'string') {
      texts.push(value);
      for (const m of value.match(/0x[0-9a-fA-F]{8,}/g) ?? []) hexes.push(m);
      return;
    }
    if (typeof value !== 'object') return;
    seen.add(value);
    if (value.revert?.name) texts.push(value.revert.name);
    for (const key of Object.keys(value)) walk(value[key], depth + 1);
    for (const key of ['message', 'shortMessage', 'data']) walk(value[key], depth + 1);
  };
  walk(error);
  for (const h of hexes) {
    try { const parsed = iface.parseError(h.slice(0, 10)); if (parsed) return parsed.name; } catch { /* not ours */ }
  }
  for (const name of ERROR_NAMES) if (texts.some((t) => t.includes(`${name}(`) || t.includes(`'${name}'`) || t === name)) return name;
  return null;
}

// Assert that an action fails with the named custom error.
export async function expectRevert(action: Promise<unknown> | (() => Promise<unknown>), name: string) {
  let failure: any = null;
  try { await (typeof action === 'function' ? action() : action); } catch (e) { failure = e; }
  if (!failure) throw new Error(`Expected the call to revert with ${name}, but it succeeded.`);
  const found = revertName(failure);
  if (found !== name) {
    throw new Error(`Expected revert ${name}, got ${found ?? 'something else'}: ${String(failure?.shortMessage ?? failure?.message).slice(0, 300)}`);
  }
}
