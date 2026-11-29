'use client';
// The connected Dev wallet (a Hardhat test account) and the functions to connect and disconnect.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { IS_MOCK } from '@/lib/config';
import { plainErrorMessage } from '@/lib/errors';
import { createDevSession } from '@/lib/wallet/dev';
import { createMockSession } from '@/lib/wallet/mock';
import type { WalletSession } from '@/lib/wallet/types';
import { useConfig } from './ConfigContext';

interface WalletValue {
  session: WalletSession | null; // null when no wallet is connected
  error: string | null;
  connectDev(index: number): void;
  disconnect(): void;
}

const WalletContext = createContext<WalletValue | null>(null);

// The Dev account the person used last is remembered in the browser, so it is connected again after a reload.
const STORAGE_KEY = 'sprintballot.wallet';

interface WalletChoice {
  kind: 'dev';
  index: number; // the Dev account number
}

// Reads the remembered wallet choice (null if there is none).
function readChoice(): WalletChoice | null {
  try {
    const savedText = window.localStorage.getItem(STORAGE_KEY);
    return JSON.parse(savedText || 'null');
  } catch {
    return null;
  }
}

// Remembers the wallet choice. Pass null to forget it.
function writeChoice(choice: WalletChoice | null) {
  try {
    if (choice) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage is blocked: ignore.
  }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const { config } = useConfig();
  const [session, setSession] = useState<WalletSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Connect a Dev wallet (a well-known test account). `index` is the account number.
  const connectDev = useCallback(
    (index: number) => {
      if (!config) {
        return;
      }
      setError(null);
      try {
        if (IS_MOCK) {
          setSession(createMockSession(index));
        } else {
          setSession(createDevSession(index, config));
        }
        writeChoice({ kind: 'dev', index: index });
      } catch (err) {
        setError(plainErrorMessage(err));
      }
    },
    [config],
  );

  // When the app starts, connect again to the Dev account used last time.
  useEffect(() => {
    if (!config || session) {
      return;
    }

    const choice = readChoice();

    if (choice && choice.kind === 'dev' && config.devWalletEnabled) {
      connectDev(choice.index ?? 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const value = useMemo<WalletValue>(() => {
    return {
      session: session,
      error: error,
      connectDev: connectDev,
      disconnect() {
        setSession(null);
        writeChoice(null);
      },
    };
  }, [session, error, connectDev]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletValue {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet must be used inside WalletProvider');
  }
  return context;
}
