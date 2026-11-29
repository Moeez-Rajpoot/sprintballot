'use client';
// Runs one contract call with the connected wallet and keeps track of its status for the screen.
import { useCallback, useState } from 'react';
import { useWallet } from '@/context/WalletContext';
import { plainErrorMessage } from '@/lib/errors';
import type { GovernanceCall, TxPhase } from '@/lib/wallet/types';

export interface TxState {
  phase: TxPhase; // idle, wallet, confirming, confirmed or failed
  hash?: string; // the transaction hash, once there is one
  error?: string; // a plain sentence when it failed
  label?: string; // what the transaction does, for example "Open voting"
}

export function useTx() {
  const { session } = useWallet();
  const [state, setState] = useState<TxState>({ phase: 'idle' });

  // Sends the call. Returns the transaction hash when it was confirmed, otherwise null.
  const run = useCallback(
    async (call: GovernanceCall, label?: string): Promise<string | null> => {
      // No wallet connected.
      if (!session) {
        setState({
          phase: 'failed',
          label: label,
          error: 'Connect a wallet first (see the wallet box at the top of the page).',
        });
        return null;
      }

      setState({ phase: 'wallet', label: label });

      try {
        // The wallet reports every step ("wallet", "confirming"...). Show it on the screen.
        const { hash } = await session.sendGovernanceCall(call, (phase, hashSoFar) => {
          setState((previous) => {
            let newHash = previous.hash;
            if (hashSoFar !== undefined) {
              newHash = hashSoFar;
            }
            return { ...previous, phase: phase, hash: newHash };
          });
        });

        setState({ phase: 'confirmed', hash: hash, label: label });
        return hash;
      } catch (err) {
        setState({ phase: 'failed', label: label, error: plainErrorMessage(err) });
        return null;
      }
    },
    [session],
  );

  // Back to "nothing happening".
  const reset = useCallback(() => {
    setState({ phase: 'idle' });
  }, []);

  // True while the wallet or the chain is working.
  const busy = state.phase === 'wallet' || state.phase === 'confirming';

  return { state, run, reset, busy };
}
