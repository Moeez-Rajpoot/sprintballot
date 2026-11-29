import type { Provider, TransactionReceipt } from 'ethers';

// Waits until the transaction is included in a block, and returns its receipt.
// It checks every 300 milliseconds. That is quicker than the normal ethers polling (4 seconds),
// which matters on a local test chain that mines instantly.
export async function waitForReceipt(provider: Provider, hash: string, timeoutMs = 60000): Promise<TransactionReceipt> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const receipt = await provider.getTransactionReceipt(hash);

    if (receipt) {
      // status 0 means the chain ran the transaction and it failed.
      if (receipt.status === 0) {
        throw new Error('The transaction was reverted by the chain.');
      }
      return receipt;
    }

    // Not included yet. Wait a little and look again.
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  throw new Error('The transaction was not confirmed in time. It may still be pending in your wallet.');
}
