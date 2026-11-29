'use client';
import type { ReactNode } from 'react';
import { AuthProvider } from './AuthContext';
import { ConfigProvider } from './ConfigContext';
import { ToastProvider } from './ToastContext';
import { WalletProvider } from './WalletContext';

// All shared state of the app, in one place.
// The order matters: a provider can only use the ones that are outside of it.
// For example the wallet needs the config, so ConfigProvider is outside WalletProvider.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider>
      <AuthProvider>
        <WalletProvider>
          <ToastProvider>{children}</ToastProvider>
        </WalletProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}
