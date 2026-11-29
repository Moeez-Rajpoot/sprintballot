// The Dev wallet: signs locally with a well-known Hardhat test key and talks straight to the test node.
import { JsonRpcProvider, Wallet } from 'ethers';
import type { AppConfig } from '../types';
import { devAccount } from './accounts';
import { createSignerSession } from './realSession';
import type { WalletSession } from './types';

export function createDevSession(index: number, config: AppConfig): WalletSession {
  const account = devAccount(index);

  const provider = new JsonRpcProvider(config.rpcUrl, config.chainId, { staticNetwork: true, cacheTimeout: -1 });
  const wallet = new Wallet(account.privateKey, provider);

  let contractAddress = '';
  if (config.contractAddress) {
    contractAddress = config.contractAddress;
  }

  return createSignerSession({
    kind: 'dev',
    label: `Dev wallet ${account.label}`,
    address: account.address,
    signer: wallet,
    provider: provider,
    contractAddress: contractAddress,
  });
}
