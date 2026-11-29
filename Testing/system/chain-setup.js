// Builds the pretend "real" system that the full system tests need. Used by both test runners
// (the one for the API tests and the one for the browser tests), so it lives in one place.
//
//   startChain()      compiles the contract, starts a Hardhat blockchain node on port 8546, deploys the contract on it
//   wipeDatabase()    creates the test database if needed and empties it
//
// Nothing here touches the demo: the demo uses the database "sprintballot" and the blockchain on port 8545.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ContractFactory, HDNodeWallet, JsonRpcProvider } from 'ethers';
import { CHAIN_FILE, RPC_URL, TEST_DATABASE_URL } from './env.js';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));
// The Hardhat tools are installed in the contract testing folder, so we use them from there.
const contractTestFolder = path.resolve(thisFolder, '../contract');

// Waits until the blockchain node answers.
async function waitForNode(provider) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      await provider.getBlockNumber();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error('The Hardhat node did not start in 60 seconds.');
}

// Finds the compiled contract (the "artifact") somewhere inside the contract testing folder.
function findArtifact(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      const found = findArtifact(full);
      if (found) {
        return found;
      }
    } else if (entry.name === 'BacklogGovernance.json') {
      return full;
    }
  }
  return null;
}

// Starts the blockchain and deploys the contract. Gives back { address, projectManager, abi, stop }.
export async function startChain() {
  if (!fs.existsSync(path.join(contractTestFolder, 'node_modules'))) {
    throw new Error('Please run "npm install" in Testing/contract first. The system tests use its Hardhat tools.');
  }

  // 1. Compile the contract.
  const compiled = spawnSync('npx', ['hardhat', 'compile'], { cwd: contractTestFolder, shell: true, stdio: 'ignore' });
  if (compiled.status !== 0) {
    throw new Error('The contract could not be compiled.');
  }

  // 2. Start the blockchain node (on port 8546, so the demo on 8545 is not disturbed).
  const nodeProcess = spawn('npx', ['hardhat', 'node', '--port', '8546'], { cwd: contractTestFolder, shell: true, stdio: 'ignore' });
  const provider = new JsonRpcProvider(RPC_URL, undefined, { staticNetwork: true, cacheTimeout: -1 });
  await waitForNode(provider);

  // 3. Deploy the contract. Account #0 of the test chain becomes the Project Manager of the contract.
  const phrase = 'test test test test test test test test test test test junk';
  const manager = HDNodeWallet.fromPhrase(phrase, '', "m/44'/60'/0'/0/0").connect(provider);
  const artifact = JSON.parse(fs.readFileSync(findArtifact(path.join(contractTestFolder, 'artifacts')), 'utf8'));
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, manager);
  const contract = await factory.deploy(manager.address);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  provider.destroy();

  // The address is only known now, so it is saved in a small file for the tests to read.
  fs.mkdirSync(path.dirname(CHAIN_FILE), { recursive: true });
  fs.writeFileSync(CHAIN_FILE, JSON.stringify({ address, projectManager: manager.address, abi: artifact.abi }));

  return {
    address,
    projectManager: manager.address,
    abi: artifact.abi,
    // Stops the blockchain node.
    stop() {
      if (nodeProcess.pid) {
        // On Windows the node runs inside a small command window process. "/T" stops the whole group.
        spawnSync('taskkill', ['/pid', String(nodeProcess.pid), '/T', '/F'], { stdio: 'ignore' });
      }
      fs.rmSync(CHAIN_FILE, { force: true });
    },
  };
}

// Creates the test database if it does not exist yet, and empties it (the tables are created afterwards by the migrations).
export async function wipeDatabase() {
  const databaseName = new URL(TEST_DATABASE_URL).pathname.replace('/', '');

  // Safety: we are going to wipe this database, so its name must say that it is for testing.
  if (!databaseName.includes('test')) {
    throw new Error(`Refusing to wipe "${databaseName}". The test database name must contain "test".`);
  }

  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName]);
  if (found.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
  }
  await admin.end();

  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();
}
