// What a connected wallet can do, no matter if it is the Dev wallet or the mock wallet.
import type { GovernanceMethod } from '../mock/mockChain';

export type { GovernanceMethod };

// Where a transaction is in its life. Shown to the user as plain words.
export type TxPhase = 'idle' | 'wallet' | 'confirming' | 'confirmed' | 'failed';

// One call to the smart contract: the name of the function and its arguments.
export interface GovernanceCall {
  method: GovernanceMethod;
  args: unknown[];
}

export type WalletKind = 'dev' | 'mock';

export interface WalletSession {
  kind: WalletKind;
  address: string;
  label: string;

  // Signs a plain text message (used to link the wallet to the account).
  signMessage(message: string): Promise<string>;

  // Sends one contract call and gives back the transaction hash once it is confirmed.
  // `onPhase` is called at every step, so the page can show "Waiting for wallet", "Confirming"...
  sendGovernanceCall(call: GovernanceCall, onPhase: (phase: TxPhase, hash?: string) => void): Promise<{ hash: string }>;
}

// Chain helpers that do not need a wallet.
export interface ChainTools {
  latestTimestamp(): Promise<number>; // the time of the newest block, in unix seconds
  increaseTime(seconds: number): Promise<number>; // fast-forward the test chain (development only)
}
