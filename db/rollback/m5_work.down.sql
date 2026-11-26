-- Only an unseeded M5 schema can be physically downgraded. Never erase capital or deliveries.
BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM procurement_programs) OR EXISTS(SELECT 1 FROM ledger_accounts WHERE kind='procurement') OR EXISTS(SELECT 1 FROM ledger_transactions WHERE kind='procurement') THEN
  RAISE EXCEPTION 'Procurement capital/history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_validate_procurement(),aether_guard_procurement_order() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_procurement_delivery(uuid),aether_assert_procurement_program(uuid);
DROP TABLE procurement_deliveries,procurement_orders,procurement_programs;
ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_account_kind;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_account_kind CHECK((kind='character' AND character_id IS NOT NULL) OR (kind='issuance' AND character_id IS NULL));
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transaction_kind;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transaction_kind CHECK(kind IN ('transfer','trade','issuance'));
COMMIT;
