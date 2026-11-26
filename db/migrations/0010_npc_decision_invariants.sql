CREATE INDEX npc_due_idx ON npc_profiles(next_decision_at,character_id);
ALTER TABLE npc_profiles ADD CONSTRAINT npc_sequence_nonnegative CHECK(decision_sequence>=0);
ALTER TABLE npc_decisions ADD CONSTRAINT npc_decision_hashes CHECK(random_seed ~ '^[a-f0-9]{64}$' AND observation_hash ~ '^[a-f0-9]{64}$');
ALTER TABLE npc_decisions ADD CONSTRAINT npc_decision_result CHECK((outcome='applied')=(result IS NOT NULL));
--> statement-breakpoint
CREATE FUNCTION aether_guard_npc_decision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE current_sequence integer; valid boolean;
BEGIN
  SELECT p.decision_sequence INTO STRICT current_sequence FROM public.npc_profiles p JOIN public.characters c ON c.id=p.character_id
    WHERE p.character_id=NEW.npc_id AND c.is_npc AND c.player_id IS NULL FOR UPDATE OF p;
  IF NEW.sequence<>current_sequence+1 OR NEW.created_in_xid<>txid_current() THEN RAISE EXCEPTION 'Invalid NPC decision sequence' USING ERRCODE='23514'; END IF;
  IF NEW.outcome='applied' THEN
    IF NEW.result->>'characterId' IS DISTINCT FROM NEW.npc_id::text THEN RAISE EXCEPTION 'NPC result actor mismatch' USING ERRCODE='23514'; END IF;
    IF NEW.action='produce' THEN
      SELECT EXISTS(SELECT 1 FROM public.production_jobs WHERE id=(NEW.result->>'jobId')::uuid AND character_id=NEW.npc_id AND created_in_xid=txid_current()) INTO valid;
    ELSIF NEW.action='sell' THEN
      SELECT EXISTS(SELECT 1 FROM public.market_orders o JOIN public.inventory_operations op ON op.id=o.id
        WHERE o.id=(NEW.result->>'orderId')::uuid AND o.seller_id=NEW.npc_id AND op.actor_id=NEW.npc_id AND op.kind='hold' AND op.created_in_xid=txid_current()) INTO valid;
    ELSIF NEW.action='buy' THEN
      SELECT EXISTS(SELECT 1 FROM public.market_orders o JOIN public.ledger_transactions t ON t.id=o.transaction_id
        WHERE o.id=(NEW.result->>'orderId')::uuid AND o.buyer_id=NEW.npc_id AND t.id=(NEW.result->>'transactionId')::uuid
        AND t.actor_id=NEW.npc_id AND t.created_in_xid=txid_current() AND o.status='filled') INTO valid;
    ELSE valid:=false;
    END IF;
    IF NOT valid THEN RAISE EXCEPTION 'NPC result has no matching action' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER npc_decision_guard BEFORE INSERT ON npc_decisions FOR EACH ROW EXECUTE FUNCTION aether_guard_npc_decision();
--> statement-breakpoint
CREATE FUNCTION aether_guard_npc_schedule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF session_user='aether_app' AND (NEW.decision_sequence<>OLD.decision_sequence+1 OR NOT EXISTS(
    SELECT 1 FROM public.npc_decisions d WHERE d.npc_id=NEW.character_id AND d.sequence=NEW.decision_sequence
      AND d.created_in_xid=txid_current() AND NEW.next_decision_at>=d.decided_at+interval '5 minutes')) THEN
    RAISE EXCEPTION 'NPC schedule requires an atomic decision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER npc_schedule_guard BEFORE UPDATE OF decision_sequence,next_decision_at ON npc_profiles FOR EACH ROW EXECUTE FUNCTION aether_guard_npc_schedule();
CREATE FUNCTION aether_validate_npc_schedule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.npc_profiles WHERE character_id=NEW.npc_id AND decision_sequence>=NEW.sequence) THEN
    RAISE EXCEPTION 'NPC schedule was not advanced' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER npc_schedule_complete AFTER INSERT ON npc_decisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_npc_schedule();
CREATE TRIGGER npc_decisions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON npc_decisions FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
