-- D-01: an on-chain proposal id only means something together with the contract it lives in.
-- A restarted or redeployed chain starts counting ids at 1 again, so the key is (contract, id).
-- Proposals linked before this migration keep contract_address NULL: they are adopted by the
-- current contract on their next sync (the sync checks they match), otherwise they stay as history.
ALTER TABLE proposals ADD COLUMN contract_address text;
ALTER TABLE proposals DROP CONSTRAINT proposals_onchain_id_key;
CREATE UNIQUE INDEX proposals_contract_onchain_key ON proposals (contract_address, onchain_id);
