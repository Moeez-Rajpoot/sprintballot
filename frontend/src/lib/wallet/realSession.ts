// A wallet session built on an ethers "signer". Used by the Dev wallet.
import { Contract, type Provider, type Signer } from 'ethers';
import { GOVERNANCE_ABI } from '../governanceAbi';
import { waitForReceipt } from './receipt';
import type { GovernanceCall, TxPhase, WalletKind, WalletSession } from './types';

export function createSignerSession(options: {
  kind: WalletKind;
  label: string;
  address: string;
  signer: Signer;
  provider: Provider;
  contractAddress: string;
}): WalletSession {
  const signer = options.signer;
  const provider = options.provider;
  const contractAddress = options.contractAddress;

  return {
    kind: options.kind,
    address: options.address,
    label: options.label,

    signMessage(message: string) {
      return signer.signMessage(message);
    },

    async sendGovernanceCall(call: GovernanceCall, onPhase: (phase: TxPhase, hash?: string) => void) {
      const contract = new Contract(contractAddress, GOVERNANCE_ABI as unknown as string[], signer);

      // 1. The wallet shows its pop-up and the person confirms.
      onPhase('wallet');
      const transaction = await contract[call.method](...call.args);

      // 2. The transaction is sent. Wait until the chain has included it.
      onPhase('confirming', transaction.hash);
      await waitForReceipt(provider, transaction.hash);

      // 3. Done.
      onPhase('confirmed', transaction.hash);
      return { hash: transaction.hash as string };
    },
  };
}
