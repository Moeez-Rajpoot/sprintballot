'use client';
// Links the connected wallet to the logged-in account by signing a one-time message.
// The result comes up as a toast, because this button is shown in more than one place on a page.
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWallet } from '@/context/WalletContext';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';

export function LinkWalletButton({ onLinked }: { onLinked?: () => void }) {
  const { session } = useWallet();
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!session || !user) {
    return null;
  }
  const alreadyLinked = user.walletAddress?.toLowerCase() === session.address.toLowerCase();
  if (alreadyLinked) {
    return null;
  }

  async function link() {
    if (!session) {
      return;
    }
    setBusy(true);
    try {
      const api = getApi();
      const { message: text } = await api.walletNonce();
      const signature = await session.signMessage(text);
      await api.linkWallet({ address: session.address, signature });
      await refresh();
      toast.show({ id: 'wallet-link', kind: 'success', testId: 'wallet-link-message', message: 'Wallet linked to your account.' });
      onLinked?.();
    } catch (err) {
      toast.show({ id: 'wallet-link', kind: 'error', testId: 'wallet-link-error', title: 'Could not link this wallet', message: plainErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn small" onClick={link} disabled={busy} data-testid="wallet-link">
      {busy ? 'Waiting for wallet...' : 'Link this wallet to my account'}
    </button>
  );
}
