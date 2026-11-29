import { describe, expect, it } from 'vitest';
import { devAccount, devAccounts } from './accounts';

describe('Hardhat dev accounts', () => {
  it('account 0 is the well-known Hardhat account', () => {
    const a = devAccount(0);
    expect(a.address).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
    expect(a.privateKey).toBe('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80');
  });
  it('account 1 and 2 match Hardhat', () => {
    expect(devAccount(1).address).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
    expect(devAccount(2).address).toBe('0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC');
  });
  it('gives twenty different accounts, like Hardhat', () => {
    const all = devAccounts();
    expect(all).toHaveLength(20);
    expect(new Set(all.map((a) => a.address)).size).toBe(20);
  });
});
