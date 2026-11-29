// Reads the chain clock and fast-forwards it on a local Hardhat node.
import { JsonRpcProvider } from 'ethers';
import type { AppConfig } from '../types';
import { IS_MOCK } from '../config';
import { mockChainTools } from './mock';
import type { ChainTools } from './types';

export function createChainTools(config: AppConfig): ChainTools {
  // In mock mode there is no real chain.
  if (IS_MOCK) {
    return mockChainTools;
  }

  const provider = new JsonRpcProvider(config.rpcUrl, config.chainId, { staticNetwork: true, cacheTimeout: -1 });

  // The time of the chain right now, in unix seconds.
  // The test chain only makes a block when something is sent to it, so the newest block can be old.
  // The "pending" block has the time the next block would get, and that moves with the clock.
  async function latestTimestamp(): Promise<number> {
    // The pending block has no number yet, which ethers refuses to read, so it is asked for with a plain call.
    const pending = await provider.send('eth_getBlockByNumber', ['pending', false]);
    if (pending && pending.timestamp) {
      return Number(BigInt(pending.timestamp));
    }

    const block = await provider.getBlock('latest');
    if (!block) {
      throw new Error('Could not read the latest block.');
    }
    return block.timestamp;
  }

  return {
    latestTimestamp: latestTimestamp,

    // Moves the clock of the test chain forward and mines one block, so the new time is used.
    async increaseTime(seconds: number) {
      await provider.send('evm_increaseTime', [Math.floor(seconds)]);
      await provider.send('evm_mine', []);
      return latestTimestamp();
    },
  };
}
