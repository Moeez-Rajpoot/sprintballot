// The well-known Hardhat test accounts. They come from a public test phrase, hold no real value
// and must never be used anywhere except a local test chain.
import { HDNodeWallet } from 'ethers';

export const HARDHAT_MNEMONIC = 'test test test test test test test test test test test junk';
export const DEV_ACCOUNT_COUNT = 20; // Hardhat creates 20 test accounts

// Whose account each one is in the demo: the seed links #0 to #4 to the team. #0 is also the contract's Project Manager.
// Any account can be linked to any login, so these names only say which one to pick for whom.
const TEAM_NAMES: Record<number, string> = { 1: 'Arjun', 2: 'Ridam', 3: 'Amrit', 4: 'Saeed' };

export interface DevAccount {
  index: number;
  address: string;
  privateKey: string;
  label: string;
}

// Making an account takes a little work, so every account is made once and kept here.
const accountsAlreadyMade = new Map<number, DevAccount>();

// The label shown to people: "Account #0 (Project Manager)", "Account #1 (Arjun)", "Account #6"...
function labelFor(index: number): string {
  if (index === 0) {
    return 'Account #0 (Project Manager)';
  }
  const name = TEAM_NAMES[index];
  if (name) {
    return `Account #${index} (${name})`;
  }
  return `Account #${index}`;
}

export function devAccount(index: number): DevAccount {
  const alreadyMade = accountsAlreadyMade.get(index);
  if (alreadyMade) {
    return alreadyMade;
  }

  // The accounts come from one phrase. The number at the end of the path chooses the account.
  const wallet = HDNodeWallet.fromPhrase(HARDHAT_MNEMONIC, '', `m/44'/60'/0'/0/${index}`);

  const account: DevAccount = {
    index: index,
    address: wallet.address,
    privateKey: wallet.privateKey,
    label: labelFor(index),
  };
  accountsAlreadyMade.set(index, account);
  return account;
}

// The first `count` accounts: #0, #1, #2 ...
export function devAccounts(count = DEV_ACCOUNT_COUNT): DevAccount[] {
  const accounts: DevAccount[] = [];
  for (let index = 0; index < count; index++) {
    accounts.push(devAccount(index));
  }
  return accounts;
}
