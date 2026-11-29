import { Interface } from 'ethers';
import { describe, expect, it } from 'vitest';
import { CONTRACT_ERROR_MESSAGES, ApiError, contractErrorName, plainErrorMessage } from './errors';
import { GOVERNANCE_ABI } from './governanceAbi';

const abiErrorNames = GOVERNANCE_ABI.filter((l) => l.startsWith('error ')).map((l) => l.replace('error ', '').replace('()', ''));

describe('contract error messages', () => {
  it('has a plain sentence for every custom error in the ABI', () => {
    expect(abiErrorNames.length).toBe(13);
    for (const name of abiErrorNames) expect(CONTRACT_ERROR_MESSAGES[name], name).toBeTruthy();
  });

  it('uses the sentence from the spec for AlreadyVoted', () => {
    expect(CONTRACT_ERROR_MESSAGES.AlreadyVoted).toBe('You have already voted on this proposal.');
  });

  it('has no technical words in the sentences', () => {
    for (const text of Object.values(CONTRACT_ERROR_MESSAGES)) {
      expect(text).not.toMatch(/revert|0x|custom error|\(\)/i);
    }
  });
});

describe('finding the error name', () => {
  const iface = new Interface(GOVERNANCE_ABI as unknown as string[]);

  it.each(abiErrorNames)('finds %s from the ethers revert object', (name) => {
    expect(contractErrorName({ revert: { name } })).toBe(name);
    expect(plainErrorMessage({ revert: { name } })).toBe(CONTRACT_ERROR_MESSAGES[name]);
  });

  it.each(abiErrorNames)('finds %s from raw revert data (like a wallet gives)', (name) => {
    const data = iface.encodeErrorResult(name, []);
    expect(contractErrorName({ data })).toBe(name);
    expect(contractErrorName({ info: { error: { data } } })).toBe(name);
  });

  it('finds the name in a Hardhat style message', () => {
    const err = new Error("VM Exception while processing transaction: reverted with custom error 'OutsideVotingWindow()'");
    expect(contractErrorName(err)).toBe('OutsideVotingWindow');
  });

  it('returns null for an unknown error', () => {
    expect(contractErrorName(new Error('boom'))).toBeNull();
  });
});

describe('plainErrorMessage', () => {
  it('explains a rejected wallet request', () => {
    expect(plainErrorMessage({ code: 'ACTION_REJECTED' })).toMatch(/rejected/i);
    expect(plainErrorMessage({ code: 4001 })).toMatch(/rejected/i);
  });
  it('passes API errors through', () => {
    expect(plainErrorMessage(new ApiError(400, 'NO_ELIGIBLE_VOTERS', 'Nobody can vote.'))).toBe('Nobody can vote.');
  });
  it('explains a missing network', () => {
    expect(plainErrorMessage(new Error('could not detect network'))).toMatch(/reach/i);
  });
  it('explains missing funds', () => {
    expect(plainErrorMessage(new Error('insufficient funds for gas'))).toMatch(/no funds/i);
  });
  it('has a fallback', () => {
    expect(plainErrorMessage(undefined)).toMatch(/something went wrong/i);
  });
});
