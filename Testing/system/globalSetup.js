// Runs ONCE before all the API full system tests, and once more at the end to clean up.
// It builds a complete little copy of the whole system:
//   1. compiles the smart contract, starts a Hardhat blockchain node on port 8546 and deploys the contract
//   2. empties the test database and creates the tables
// The back end is started inside the tests, and talks to this blockchain and this database.

import { startChain, wipeDatabase } from './chain-setup.js';
import { closePool } from '../../backend/src/db';
import { runMigrations } from '../../backend/src/migrate';

export default async function setup() {
  const chain = await startChain();

  await wipeDatabase();
  await runMigrations();
  await closePool();

  // This function runs at the very end: it stops the blockchain node.
  return async function teardown() {
    chain.stop();
  };
}
