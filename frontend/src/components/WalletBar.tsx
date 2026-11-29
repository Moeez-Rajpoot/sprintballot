'use client';
// The bar under the header: shows the connected wallet and lets the user connect one.
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useConfig } from '@/context/ConfigContext';
import { useWallet } from '@/context/WalletContext';
import { shortHex } from '@/lib/format';
import { devAccounts } from '@/lib/wallet/accounts';
import { LinkWalletButton } from './LinkWalletButton';

export function WalletBar() {
  const { config } = useConfig();
  const { user } = useAuth();
  const wallet = useWallet();
  const [selectedAccount, setSelectedAccount] = useState(0); // the Dev account chosen in the list

  // The config is needed to know whether Dev wallets are allowed.
  if (!config) {
    return null;
  }
  const session = wallet.session;

  // The little dot is green when a wallet is connected.
  let dotClass = 'wallet-dot';
  if (session) {
    dotClass = 'wallet-dot wallet-dot-on';
  }

  // "Wrong wallet": the account has a linked wallet, but the connected one is a different wallet.
  let showWrongWalletBadge = false;
  if (user && user.walletAddress && session) {
    showWrongWalletBadge = user.walletAddress.toLowerCase() !== session.address.toLowerCase();
  }

  return (
    <div className="wallet-bar" role="region" aria-label="Wallet">
      <div className="wallet-bar-inner">
        {/* Left side: which wallet is connected */}
        <div className="wallet-bar-left">
          <span className={dotClass} aria-hidden="true" />
          <span className="wallet-bar-status" data-testid="wallet-status">
            {session ? (
              <>
                <strong>{session.label}</strong>
                <span className="wallet-address mono" data-testid="wallet-address" title={session.address}>
                  {shortHex(session.address, 8, 6)}
                </span>
              </>
            ) : (
              <span className="wallet-bar-unconnected">No wallet connected</span>
            )}
          </span>
          {showWrongWalletBadge && (
            <span className="wallet-mismatch-badge" data-testid="wallet-mismatch">
              Wrong wallet
            </span>
          )}
        </div>

        {/* Right side: buttons to link, connect or disconnect */}
        <div className="wallet-bar-right">
          {session ? (
            <>
              <LinkWalletButton />
              <button type="button" className="wallet-btn wallet-btn-ghost" onClick={wallet.disconnect} data-testid="wallet-disconnect">
                Disconnect
              </button>
            </>
          ) : (
            <>
              {/* The Dev wallet list (test accounts), only when the server allows it */}
              {config.devWalletEnabled && (
                <div className="wallet-dev-row">
                  <label htmlFor="dev-account" className="sr-only">
                    Dev wallet account
                  </label>
                  <select
                    id="dev-account"
                    value={selectedAccount}
                    onChange={(event) => setSelectedAccount(Number(event.target.value))}
                    data-testid="dev-account-select"
                    className="wallet-select"
                  >
                    {devAccounts().map((account) => (
                      <option key={account.index} value={account.index}>
                        {account.label} {shortHex(account.address, 6, 4)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="wallet-btn wallet-btn-primary"
                    onClick={() => wallet.connectDev(selectedAccount)}
                    data-testid="wallet-connect-dev"
                  >
                    Use Dev wallet
                  </button>
                </div>
              )}
            </>
          )}

          {wallet.error && (
            <span role="alert" className="wallet-error" data-testid="wallet-error">
              {wallet.error}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
