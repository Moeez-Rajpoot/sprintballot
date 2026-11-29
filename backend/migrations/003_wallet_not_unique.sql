-- A wallet no longer belongs to one account only. The Dev wallets use public test keys, so "ownership" proves nothing,
-- and a team needs to be able to use the same test account for a real person and for a demo account.
-- The contract still counts one ballot per wallet address: when two members of a project share a wallet,
-- only the first of them is put on the voter list of a new proposal (see listEligibleVoters).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_wallet_address_key;
