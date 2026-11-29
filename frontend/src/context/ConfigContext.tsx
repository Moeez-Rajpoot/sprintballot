'use client';
// Loads /config once (chain id, rpc url, contract address, dev wallet flag) and shares it with the whole app.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import type { AppConfig } from '@/lib/types';
import { createChainTools } from '@/lib/wallet/chainTools';
import type { ChainTools } from '@/lib/wallet/types';

interface ConfigValue {
  config: AppConfig | null; // null until it is loaded
  error: string | null;
  chainTools: ChainTools | null; // helpers to read the chain clock (null until the config is loaded)
}

const ConfigContext = createContext<ConfigValue>({ config: null, error: null, chainTools: null });

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load the config when the app starts.
  useEffect(() => {
    let cancelled = false; // true when the app was closed before the answer came

    getApi()
      .getConfig()
      .then((loadedConfig) => {
        if (!cancelled) {
          setConfig(loadedConfig);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(plainErrorMessage(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // The chain helpers can only be made once we know where the chain is.
  const chainTools = useMemo(() => {
    if (!config) {
      return null;
    }
    return createChainTools(config);
  }, [config]);

  const value = useMemo(() => ({ config, error, chainTools }), [config, error, chainTools]);

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useConfig(): ConfigValue {
  return useContext(ConfigContext);
}
