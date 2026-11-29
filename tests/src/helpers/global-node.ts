// Vitest global setup: start one Hardhat node for the whole run, stop it at the end.
import { startNode } from './chain.ts';

let stop: (() => Promise<void>) | undefined;

export async function setup() {
  stop = await startNode();
}
export async function teardown() {
  await stop?.();
}
