BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM civic_proposals) OR EXISTS(SELECT 1 FROM civic_cash_movements) OR EXISTS(SELECT 1 FROM civic_market_levies) THEN RAISE EXCEPTION 'Civic history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_civic_proposal_changed(),aether_guard_civic_proposal(),aether_guard_civic_elector(),aether_guard_civic_vote(),aether_guard_local_policy(),aether_guard_public_capacity(),aether_validate_civic_money(),aether_validate_market_levy(),aether_guard_civic_cash_actor(),aether_guard_civic_opening(),aether_guard_civic_levy() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_civic_proposal(uuid),aether_assert_civic_money(uuid);
-- Seeded civic treasuries are zero and have no postings when there is no history.
DELETE FROM ledger_accounts WHERE kind='civic';
ALTER TABLE ledger_accounts DROP COLUMN council_id;
DROP TABLE civic_market_levies,civic_cash_movements,civic_votes,civic_electors,civic_proposals,local_councils;
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_account_kind;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_account_kind CHECK((kind='character' AND character_id IS NOT NULL AND organization_id IS NULL) OR (kind IN ('issuance','procurement') AND character_id IS NULL AND organization_id IS NULL) OR (kind='organization' AND character_id IS NULL AND organization_id IS NOT NULL));
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transaction_kind;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transaction_kind CHECK(kind IN ('transfer','trade','issuance','procurement','organization'));
COMMIT;
