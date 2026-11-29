// Small helpers to show dates, addresses, hashes and stages in a friendly way.
import type { ProposalStatus } from './types';

// Shortens a long text like a wallet address: 0x1234...abcd
export function shortHex(value: string | null | undefined, head = 6, tail = 4): string {
  if (!value) {
    return '';
  }
  // Too short to shorten.
  if (value.length <= head + tail + 3) {
    return value;
  }
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

// Shows a date and time for people, in their own language and time zone.
// A number is read as unix seconds, a text as an ISO date.
export function formatDateTime(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') {
    return '';
  }

  let date: Date;
  if (typeof iso === 'number') {
    date = new Date(iso * 1000);
  } else {
    date = new Date(iso);
  }

  // Not a real date: show the original text.
  if (Number.isNaN(date.getTime())) {
    return String(iso);
  }
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// ISO date text -> unix seconds.
export function isoToUnix(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

// Unix seconds -> ISO date text.
export function unixToIso(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

// Unix seconds -> the value for an <input type="datetime-local">, in the user's own time zone.
// Example: 2026-11-27T09:30
export function unixToLocalInput(seconds: number): string {
  const date = new Date(seconds * 1000);

  // Two digits: 5 becomes "05".
  function twoDigits(number: number): string {
    return String(number).padStart(2, '0');
  }

  const year = date.getFullYear();
  const month = twoDigits(date.getMonth() + 1); // getMonth() counts from 0
  const day = twoDigits(date.getDate());
  const hours = twoDigits(date.getHours());
  const minutes = twoDigits(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// The value of an <input type="datetime-local"> -> ISO date text.
export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}

// Seconds -> a rough length of time, for example "5 minutes" or "2 days".
export function formatDuration(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.round(seconds));

  if (wholeSeconds < 60) {
    return `${wholeSeconds} seconds`;
  }
  if (wholeSeconds < 3600) {
    return `${Math.round(wholeSeconds / 60)} minutes`;
  }
  if (wholeSeconds < 86400) {
    return `${Math.round(wholeSeconds / 3600)} hours`;
  }
  return `${Math.round(wholeSeconds / 86400)} days`;
}

// The name of each proposal stage, as shown to people.
export const STATUS_LABELS: Record<ProposalStatus, string> = {
  DRAFT_DB: 'Draft (not on chain yet)',
  DRAFT: 'Created on chain',
  OPEN: 'Voting open',
  CLOSED: 'Voting closed',
  FINALISED: 'Finalised',
  FAILED: 'Failed (quorum not met)',
};

// The stages in the order they happen (FAILED is not a normal step).
export const STATUS_STEPS: ProposalStatus[] = ['DRAFT_DB', 'DRAFT', 'OPEN', 'CLOSED', 'FINALISED'];

export function roleLabel(role: string): string {
  if (role === 'PROJECT_MANAGER') {
    return 'Project Manager';
  }
  return 'Team Member';
}

// Why an item was left out of the sprint, as shown to people.
export const SKIP_LABELS: Record<string, string> = {
  DOES_NOT_FIT: 'Does not fit',
  TOO_LARGE: 'Too large',
  NO_VOTES: 'No votes',
  CIRCULAR_DEPENDENCY: 'Circular dependency',
  MISSING_DEPENDENCY: 'Missing dependency',
};

// Why an item is in the sprint, as shown to people.
export const SELECT_LABELS: Record<string, string> = {
  VOTED: 'Chosen by votes',
  REQUIRED_BY_OTHER: 'Needed by another item',
};

// Votes arrive either as a list (by candidate position) or as an object (by item id).
// This turns both into a list that follows the order of the candidates.
export function countsAsList(
  counts: number[] | Record<string, number> | null | undefined,
  candidates: { itemId: string }[],
): number[] | null {
  if (!counts) {
    return null;
  }

  if (Array.isArray(counts)) {
    return counts.map(Number);
  }

  return candidates.map((candidate) => {
    const votes = counts[candidate.itemId];
    if (votes === undefined || votes === null) {
      return 0;
    }
    return Number(votes);
  });
}
