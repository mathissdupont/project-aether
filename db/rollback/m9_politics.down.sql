BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM state_elections) OR EXISTS(SELECT 1 FROM state_cash_movements) OR EXISTS(SELECT 1 FROM office_holders) THEN RAISE EXCEPTION 'State political history exists; use a forward repair or verified backup'; END IF; END $$;
CREATE OR REPLACE FUNCTION aether_validate_civic_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN
 IF TG_TABLE_NAME='civic_cash_movements' THEN PERFORM public.aether_assert_civic_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='civic') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='civic') THEN SELECT id INTO STRICT r_id FROM public.civic_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_civic_money(r_id); END IF; RETURN NULL;
END; $$;
DROP FUNCTION IF EXISTS aether_state_election_changed(),aether_guard_state_election(),aether_guard_state_elector(),aether_guard_state_candidate(),aether_guard_state_vote(),aether_guard_office_holder(),aether_guard_office_retirement(),aether_guard_state_cash(),aether_validate_state_money() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_state_election(uuid),aether_assert_state_money(uuid);
DELETE FROM ledger_accounts WHERE kind='state';
ALTER TABLE ledger_accounts DROP COLUMN state_id;
DROP TABLE state_cash_movements,office_holders,state_votes,state_candidates,state_electors,state_elections,state_offices;
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_account_kind;
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK ((("ledger_accounts"."kind"='character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL)) AND "ledger_accounts"."council_id" IS NULL OR ("ledger_accounts"."kind"='civic' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NOT NULL));
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transaction_kind;
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transaction_kind CHECK(kind IN ('transfer','trade','issuance','procurement','organization','civic'));
COMMIT;
