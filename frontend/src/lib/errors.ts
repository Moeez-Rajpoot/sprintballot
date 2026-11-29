// Turns technical errors (contract reverts, wallet problems, API errors) into plain sentences.
import { Interface } from 'ethers';
import { GOVERNANCE_ABI } from './governanceAbi';

// Every custom error of the BacklogGovernance contract, in plain English.
export const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  NotProjectManager: 'Only the Project Manager can do this. Connect the Project Manager wallet and try again.',
  ProposalNotFound: 'This proposal does not exist on the blockchain yet.',
  InvalidState: 'The proposal is not in the right stage for this action. Refresh the page to see its current stage.',
  InvalidParameters: 'The proposal settings are not valid. Check the number of items (2 to 32), the voters, the number of choices, the quorum and that the end time is later than the start time and still in the future.',
  NotEligible: 'This wallet is not on the voter list for this proposal.',
  AlreadyVoted: 'You have already voted on this proposal.',
  OutsideVotingWindow: 'Voting is not possible right now. It is either before the start time or after the end time.',
  TooManySelections: 'You selected more items than this proposal allows.',
  InvalidSelection: 'Your selection is not valid. Pick at least one item from the list.',
  DuplicateSelection: 'You selected the same item more than once.',
  VotingStillOpen: 'Voting is still open. The proposal can only be closed after its end time.',
  QuorumNotMet: 'Not enough people voted (quorum not met), so the result cannot be finalised. You can mark the proposal as failed instead.',
  QuorumMet: 'Enough people voted (quorum met), so the proposal cannot be marked as failed. Finalise it instead.',
};

// The names of the contract errors we know.
const KNOWN_ERROR_NAMES = Object.keys(CONTRACT_ERROR_MESSAGES);

// Used to read the raw error data of the contract.
const contractInterface = new Interface(GOVERNANCE_ABI as unknown as string[]);

// Looks for the raw revert data (text that starts with 0x) in the different places
// where wallets and nodes put it. Returns null if there is none.
function findRevertData(err: any): string | null {
  const places = [
    err?.data,
    err?.error?.data,
    err?.info?.error?.data,
    err?.info?.error?.data?.data,
    err?.error?.data?.data,
  ];

  for (const place of places) {
    const looksLikeRevertData = typeof place === 'string' && place.startsWith('0x') && place.length >= 10;
    if (looksLikeRevertData) {
      return place;
    }
  }
  return null;
}

// Finds the name of the contract error inside an error object, or null if there is none.
export function contractErrorName(err: unknown): string | null {
  const error = err as any;

  // ethers may already have decoded the error.
  const decodedName = error?.revert?.name;
  if (decodedName && KNOWN_ERROR_NAMES.includes(decodedName)) {
    return decodedName;
  }

  // Try decoding the raw revert data ourselves.
  const revertData = findRevertData(error);
  if (revertData) {
    try {
      const parsed = contractInterface.parseError(revertData);
      if (parsed && KNOWN_ERROR_NAMES.includes(parsed.name)) {
        return parsed.name;
      }
    } catch {
      // Not a known error. Fall through.
    }
  }

  // Look for the error name in the error message text.
  const messages = [
    error?.shortMessage,
    error?.reason,
    error?.message,
    error?.info?.error?.message,
    error?.error?.message,
  ];
  const allText = messages.filter(Boolean).join(' ');
  const pattern = new RegExp(`\\b(${KNOWN_ERROR_NAMES.join('|')})\\b`);
  const match = allText.match(pattern);
  if (match) {
    return match[1];
  }
  return null;
}

// True when the person pressed "Reject" in their wallet.
function isUserRejection(err: any): boolean {
  return err?.code === 'ACTION_REJECTED' || err?.code === 4001 || err?.info?.error?.code === 4001;
}

// The main function used by the screens: any error goes in, one plain sentence comes out.
export function plainErrorMessage(err: unknown): string {
  const error = err as any;

  if (isUserRejection(error)) {
    return 'You rejected the request in your wallet, so nothing was sent.';
  }

  // A known error of the smart contract.
  const contractError = contractErrorName(error);
  if (contractError) {
    return CONTRACT_ERROR_MESSAGES[contractError];
  }

  // An error from our own API already has a plain sentence.
  if (error instanceof ApiError) {
    return error.message;
  }

  // Other errors: look at the text and recognise the common cases.
  const text = String(error?.shortMessage || error?.message || '');

  if (/insufficient funds/i.test(text)) {
    return 'This wallet has no funds to pay the network fee.';
  }
  if (/could not detect network|failed to fetch|ECONNREFUSED|NetworkError|network error/i.test(text)) {
    return 'Could not reach the blockchain or the server. Check that it is running and try again.';
  }
  if (/nonce/i.test(text)) {
    return 'The wallet and the chain disagree about the transaction number. Reset the wallet account or try again.';
  }

  if (text) {
    return `Something went wrong: ${text}`;
  }
  return 'Something went wrong. Please try again.';
}

// The error thrown by the API client. It carries the error code and the sentence of the back end.
export class ApiError extends Error {
  status: number; // HTTP status, for example 404 (0 when the server could not be reached)
  code: string; // for example "NOT_FOUND"

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}
