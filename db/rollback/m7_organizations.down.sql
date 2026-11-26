-- Never destroy organizations, treasury or membership history.
BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM organizations) OR EXISTS(SELECT 1 FROM ledger_accounts WHERE kind='organization') OR EXISTS(SELECT 1 FROM ledger_transactions WHERE kind='organization') THEN
 RAISE EXCEPTION 'Organization history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_organization_changed(),aether_guard_organization(),aether_guard_organization_member(),aether_guard_organization_invitation(),aether_guard_member_retirement(),aether_guard_organization_money(),aether_validate_organization_money() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_organization_payment(uuid),aether_assert_organization(uuid);
ALTER TABLE ledger_accounts DROP COLUMN organization_id;
DROP TABLE organization_actions,organization_invitations,organization_memberships,organizations;
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_account_kind;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_account_kind CHECK((kind='character' AND character_id IS NOT NULL) OR (kind IN ('issuance','procurement') AND character_id IS NULL));
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transaction_kind;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transaction_kind CHECK(kind IN ('transfer','trade','issuance','procurement'));
COMMIT;
