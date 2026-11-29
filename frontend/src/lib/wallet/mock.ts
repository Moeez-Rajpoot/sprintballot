// The fake wallet and chain helpers for mock mode. They use the pretend chain from mock/mockChain.ts.
import { getChain } from '../mock/mockDb';
import { devAccount } from './accounts';
import type { ChainTools, GovernanceCall, TxPhase, WalletSession } from './types';

// Waits a moment, so the pages show the "waiting" steps like with a real wallet.
function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function createMockSession(index: number): WalletSession {
  const account = devAccount(index);

  return {
    kind: 'mock',
    label: `Dev wallet ${account.label}`,
    address: account.address,

    async signMessage() {
      return 'mock-sig-' + account.address;
    },

    async sendGovernanceCall(call: GovernanceCall, onPhase: (phase: TxPhase, hash?: string) => void) {
      onPhase('wallet');
      await pause(60);

      // The pretend chain throws the same custom errors as the real contract.
      const { hash } = getChain().execute(account.address, call.method, call.args as any[]);

      onPhase('confirming', hash);
      await pause(60);

      onPhase('confirmed', hash);
      return { hash: hash };
    },
  };
}

export const mockChainTools: ChainTools = {
  async latestTimestamp() {
    return getChain().now();
  },
  async increaseTime(seconds) {
    return getChain().increaseTime(seconds);
  },
};
