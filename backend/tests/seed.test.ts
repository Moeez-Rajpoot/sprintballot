// The demo seed brings an older database up to date: same names, logins and wallets as a new one.
import { Wallet } from 'ethers';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '../src/db';
import { seed } from '../src/seed';
import { linkWallet, makeApp, resetData, shutdown, signup } from './helpers/world';

const app = makeApp();
beforeEach(resetData);
afterAll(shutdown);

const row = async (email: string) =>
  (await getPool().query('SELECT id, name, wallet_address FROM users WHERE email = $1', [email])).rows[0];

describe('seed', () => {
  it('gives the demo accounts name-based logins', async () => {
    await seed();
    const emails = (await getPool().query('SELECT email FROM users ORDER BY email')).rows.map((r: any) => r.email);
    expect(emails).toEqual(['amrit@example.com', 'arjun@example.com', 'moeez@example.com', 'ridam@example.com', 'saeed@example.com']);
  });

  it('puts the demo Project Manager on Hardhat account #0, even if another wallet was linked before', async () => {
    const pm = await signup(app, 'moeez@example.com', 'Pat Manager');
    await linkWallet(app, pm.token, Wallet.createRandom());
    await seed();
    expect((await row('moeez@example.com')).wallet_address).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  });

  it('can run twice without changing anything', async () => {
    await seed();
    const first = await getPool().query('SELECT email, name, wallet_address FROM users ORDER BY email');
    await seed();
    const second = await getPool().query('SELECT email, name, wallet_address FROM users ORDER BY email');
    expect(second.rows).toEqual(first.rows);
    expect(first.rows.map((r: any) => r.name).sort()).toEqual(['Amrit', 'Arjun', 'Moeez', 'Ridam', 'Saeed']);
  });
});
