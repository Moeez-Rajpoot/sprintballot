// Vitest global setup for the API tests: Hardhat node + fresh contract + empty database + real back end.
import { startNode, newProvider, accounts, deployGovernance } from './chain.ts';
import { API_PORT, resetDatabase, startBackend } from './stack.ts';

const stops: Array<() => unknown> = [];

export async function setup(project: any) {
  stops.push(await startNode());
  const provider = newProvider();
  const contract = await deployGovernance(accounts(provider)[0]);
  const address = await contract.getAddress();
  await resetDatabase();
  const backend = await startBackend({ port: API_PORT, contractAddress: address });
  stops.push(backend.stop);
  project.provide('stack', { apiUrl: backend.url, contractAddress: address });
}

export async function teardown() {
  for (const stop of stops.reverse()) await stop();
}

declare module 'vitest' {
  export interface ProvidedContext { stack: { apiUrl: string; contractAddress: string } }
}
