CREATE FUNCTION aether_assert_procurement_program(program_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.procurement_programs%ROWTYPE; a public.ledger_accounts%ROWTYPE; funded numeric; spent numeric; demand numeric;
BEGIN
 SELECT * INTO STRICT p FROM public.procurement_programs WHERE id=program_id;
 SELECT * INTO STRICT a FROM public.ledger_accounts WHERE id=p.account_id;
 IF a.kind<>'procurement' OR a.character_id IS NOT NULL OR a.world_id<>p.world_id OR NOT EXISTS(
   SELECT 1 FROM public.characters c WHERE c.id=p.buyer_id AND c.is_npc AND c.world_id=p.world_id AND c.settlement_id=p.settlement_id) THEN
   RAISE EXCEPTION 'Invalid procurement owner/account' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(e.delta),0) INTO funded FROM public.ledger_entries e JOIN public.ledger_transactions t ON t.id=e.transaction_id WHERE e.account_id=a.id AND t.kind='issuance';
 SELECT COALESCE(sum(d.payment),0) INTO spent FROM public.procurement_deliveries d JOIN public.procurement_orders o ON o.id=d.order_id WHERE o.program_id=p.id;
 SELECT COALESCE(sum(target::numeric*unit_price),0) INTO demand FROM public.procurement_orders WHERE program_id=p.id;
 IF funded<>p.initial_budget OR a.balance::numeric<>p.initial_budget::numeric-spent OR demand<>p.initial_budget THEN
   RAISE EXCEPTION 'Procurement budget does not reconcile' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.procurement_orders o WHERE o.program_id=p.id AND o.delivered::numeric<>(SELECT COALESCE(sum(quantity),0) FROM public.procurement_deliveries WHERE order_id=o.id)) THEN
   RAISE EXCEPTION 'Procurement delivered cache mismatch' USING ERRCODE='23514'; END IF;
END; $$;
--> statement-breakpoint
CREATE FUNCTION aether_assert_procurement_delivery(delivery_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d public.procurement_deliveries%ROWTYPE; o public.procurement_orders%ROWTYPE; p public.procurement_programs%ROWTYPE; t public.ledger_transactions%ROWTYPE; op public.inventory_operations%ROWTYPE; wallet_id uuid;
BEGIN
 SELECT * INTO STRICT d FROM public.procurement_deliveries WHERE id=delivery_id;
 SELECT * INTO STRICT o FROM public.procurement_orders WHERE id=d.order_id;
 SELECT * INTO STRICT p FROM public.procurement_programs WHERE id=o.program_id;
 SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=d.transaction_id;
 SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=d.id;
 SELECT id INTO STRICT wallet_id FROM public.ledger_accounts WHERE character_id=d.seller_id;
 IF d.seller_id=p.buyer_id OR d.payment::numeric<>d.quantity::numeric*o.unit_price OR t.kind<>'procurement' OR t.actor_id<>d.seller_id OR t.world_id<>p.world_id
   OR t.metadata->>'deliveryId' IS DISTINCT FROM d.id::text OR t.metadata->>'orderId' IS DISTINCT FROM o.id::text
   OR t.reference<>'procurement:'||d.id::text OR op.kind<>'transfer' OR op.actor_id<>d.seller_id
   OR op.created_in_xid<>d.created_in_xid OR t.created_in_xid<>d.created_in_xid
   OR NOT EXISTS(SELECT 1 FROM public.characters WHERE id=d.seller_id AND world_id=p.world_id AND settlement_id=p.settlement_id) THEN
   RAISE EXCEPTION 'Invalid procurement delivery' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(
   SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=p.account_id AND delta=-d.payment) OR NOT EXISTS(
   SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=wallet_id AND delta=d.payment) THEN
   RAISE EXCEPTION 'Procurement payment mismatch' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM public.inventory_movements WHERE operation_id=op.id)<>2 OR NOT EXISTS(
   SELECT 1 FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=op.id
     AND i.character_id=d.seller_id AND i.settlement_id=p.settlement_id AND i.item_id=o.item_id AND m.delta=-d.quantity AND m.reserved_delta=0 AND m.incoming_delta=0) OR NOT EXISTS(
   SELECT 1 FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=op.id
     AND i.character_id=p.buyer_id AND i.settlement_id=p.settlement_id AND i.item_id=o.item_id AND m.delta=d.quantity AND m.reserved_delta=0 AND m.incoming_delta=0) THEN
   RAISE EXCEPTION 'Procurement goods mismatch' USING ERRCODE='23514'; END IF;
 PERFORM public.aether_assert_procurement_program(p.id);
END; $$;
--> statement-breakpoint
CREATE FUNCTION aether_validate_procurement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE posting_id uuid; posting public.ledger_transactions%ROWTYPE; d public.procurement_deliveries%ROWTYPE; p public.procurement_programs%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='procurement_deliveries' THEN
   IF NEW.created_in_xid<>txid_current() THEN RAISE EXCEPTION 'Procurement receipt finalized' USING ERRCODE='23514'; END IF;
   PERFORM public.aether_assert_procurement_delivery(NEW.id); RETURN NULL;
 ELSIF TG_TABLE_NAME='procurement_programs' THEN PERFORM public.aether_assert_procurement_program(NEW.id); RETURN NULL;
 ELSIF TG_TABLE_NAME='procurement_orders' THEN PERFORM public.aether_assert_procurement_program(NEW.program_id); RETURN NULL;
 END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN posting_id:=NEW.transaction_id; ELSE posting_id:=NEW.id; END IF;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=posting_id;
 IF posting.kind='procurement' THEN
   SELECT * INTO STRICT d FROM public.procurement_deliveries WHERE transaction_id=posting.id;
   PERFORM public.aether_assert_procurement_delivery(d.id);
 ELSE
   FOR p IN SELECT pr.* FROM public.procurement_programs pr JOIN public.ledger_entries e ON e.account_id=pr.account_id WHERE e.transaction_id=posting.id LOOP
     IF posting.kind<>'issuance' OR session_user='aether_app' OR posting.reference<>'procurement-capital:'||p.id::text||':v1' OR posting.actor_id<>p.buyer_id THEN
       RAISE EXCEPTION 'Procurement money requires a delivery' USING ERRCODE='23514'; END IF;
     PERFORM public.aether_assert_procurement_program(p.id);
   END LOOP;
 END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER procurement_program_complete AFTER INSERT ON procurement_programs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_procurement();
CREATE CONSTRAINT TRIGGER procurement_order_complete AFTER INSERT OR UPDATE ON procurement_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_procurement();
CREATE CONSTRAINT TRIGGER procurement_delivery_complete AFTER INSERT ON procurement_deliveries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_procurement();
CREATE CONSTRAINT TRIGGER procurement_posting_complete AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_procurement();
CREATE CONSTRAINT TRIGGER procurement_entry_complete AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_procurement();
--> statement-breakpoint
CREATE FUNCTION aether_guard_procurement_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.id,NEW.program_id,NEW.item_id,NEW.unit_price,NEW.target) IS DISTINCT FROM (OLD.id,OLD.program_id,OLD.item_id,OLD.unit_price,OLD.target) THEN
   RAISE EXCEPTION 'Procurement terms are immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER procurement_terms_immutable BEFORE UPDATE ON procurement_orders FOR EACH ROW EXECUTE FUNCTION aether_guard_procurement_order();
CREATE TRIGGER procurement_programs_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON procurement_programs FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER procurement_orders_no_delete BEFORE DELETE OR TRUNCATE ON procurement_orders FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER procurement_deliveries_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON procurement_deliveries FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
