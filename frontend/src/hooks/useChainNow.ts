'use client';
// The chain's own clock (the latest block time). It is not the same as the computer clock,
// because a test chain can be fast-forwarded.
import { useCallback, useEffect, useState } from 'react';
import { CHAIN_TIME_EVENT } from '@/components/DevTools';
import { useConfig } from '@/context/ConfigContext';

export function useChainNow(): { now: number | null; refresh(): Promise<void> } {
  const { chainTools } = useConfig();
  const [now, setNow] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (!chainTools) {
      return;
    }
    try {
      setNow(await chainTools.latestTimestamp());
    } catch {
      // The chain may be down. Keep the old value.
    }
  }, [chainTools]);

  useEffect(() => {
    void refresh();
    // When the clock is moved forward in the Dev tools, read the time again.
    const onFastForward = () => {
      void refresh();
    };
    window.addEventListener(CHAIN_TIME_EVENT, onFastForward);
    return () => window.removeEventListener(CHAIN_TIME_EVENT, onFastForward);
  }, [refresh]);

  return { now, refresh };
}
