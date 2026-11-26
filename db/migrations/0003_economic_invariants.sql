-- Cached balances may only be changed by journal triggers, never by the runtime role.
CREATE FUNCTION aether_apply_ledger_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE posting public.ledger_transactions%ROWTYPE; account public.ledger_accounts%ROWTYPE;
BEGIN
  SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id = NEW.transaction_id;
  IF posting.created_in_xid <> txid_current() THEN RAISE EXCEPTION 'Posting is already finalized' USING ERRCODE='23514'; END IF;
  SELECT * INTO STRICT account FROM public.ledger_accounts WHERE id = NEW.account_id FOR UPDATE;
  IF account.world_id <> posting.world_id THEN RAISE EXCEPTION 'World mismatch' USING ERRCODE='23514'; END IF;
  IF (account.kind = 'issuance' OR posting.kind = 'issuance') AND session_user = 'aether_app' THEN
    RAISE EXCEPTION 'Runtime cannot issue money' USING ERRCODE='42501';
  END IF;
  UPDATE public.ledger_accounts SET balance = balance + NEW.delta WHERE id = NEW.account_id;
  RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER apply_ledger_entry BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION aether_apply_ledger_entry();
--> statement-breakpoint
CREATE FUNCTION aether_validate_posting() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE posting_id uuid; entry_count integer; total numeric;
BEGIN
  IF TG_TABLE_NAME = 'ledger_transactions' THEN posting_id := NEW.id; ELSE posting_id := NEW.transaction_id; END IF;
  SELECT count(*), COALESCE(sum(delta),0) INTO entry_count,total FROM public.ledger_entries WHERE transaction_id=posting_id;
  IF entry_count < 2 OR total <> 0 THEN RAISE EXCEPTION 'Unbalanced posting' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER posting_must_balance AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_posting();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER entries_must_balance AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_posting();
--> statement-breakpoint
CREATE FUNCTION aether_apply_inventory_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE operation public.inventory_operations%ROWTYPE; actor_world uuid; target_world uuid;
BEGIN
  SELECT * INTO STRICT operation FROM public.inventory_operations WHERE id=NEW.operation_id;
  IF operation.created_in_xid <> txid_current() THEN RAISE EXCEPTION 'Inventory operation finalized' USING ERRCODE='23514'; END IF;
  IF operation.kind='issuance' AND session_user='aether_app' THEN RAISE EXCEPTION 'Runtime cannot issue goods' USING ERRCODE='42501'; END IF;
  SELECT world_id INTO STRICT actor_world FROM public.characters WHERE id=operation.actor_id;
  SELECT c.world_id INTO STRICT target_world FROM public.inventories i JOIN public.characters c ON c.id=i.character_id WHERE i.id=NEW.inventory_id;
  IF actor_world <> target_world THEN RAISE EXCEPTION 'World mismatch' USING ERRCODE='23514'; END IF;
  UPDATE public.inventories SET quantity=quantity+NEW.delta, reserved=reserved+NEW.reserved_delta WHERE id=NEW.inventory_id;
  RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER apply_inventory_movement BEFORE INSERT ON inventory_movements FOR EACH ROW EXECUTE FUNCTION aether_apply_inventory_movement();
--> statement-breakpoint
CREATE FUNCTION aether_validate_inventory_operation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE operation_id uuid; operation_kind text; n integer; item_count integer; total numeric; bad boolean;
BEGIN
  IF TG_TABLE_NAME='inventory_operations' THEN operation_id:=NEW.id; ELSE operation_id:=NEW.operation_id; END IF;
  SELECT kind INTO STRICT operation_kind FROM public.inventory_operations WHERE id=operation_id;
  SELECT count(*), count(DISTINCT i.item_id), COALESCE(sum(m.delta),0) INTO n,item_count,total
    FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=operation_id;
  IF operation_kind IN ('transfer','trade') THEN
    IF n<>2 OR item_count<>1 OR total<>0 THEN RAISE EXCEPTION 'Unbalanced goods transfer' USING ERRCODE='23514'; END IF;
    SELECT EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=operation_id AND
      (m.delta=0 OR (operation_kind='transfer' AND m.reserved_delta<>0) OR
      (operation_kind='trade' AND m.reserved_delta <> CASE WHEN m.delta<0 THEN m.delta ELSE 0 END))) INTO bad;
  ELSIF operation_kind='hold' THEN
    SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=operation_id AND (m.delta<>0 OR m.reserved_delta<=0)) INTO bad;
  ELSIF operation_kind='release' THEN
    SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=operation_id AND (m.delta<>0 OR m.reserved_delta>=0)) INTO bad;
  ELSE
    SELECT n<1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=operation_id AND (m.delta<=0 OR m.reserved_delta<>0)) INTO bad;
  END IF;
  IF bad THEN RAISE EXCEPTION 'Invalid inventory operation' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER inventory_operation_complete AFTER INSERT ON inventory_operations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_inventory_operation();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER inventory_movement_complete AFTER INSERT ON inventory_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_inventory_operation();
--> statement-breakpoint
CREATE FUNCTION aether_validate_reservations() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE inv_id uuid; cached bigint; held numeric;
BEGIN
  IF TG_TABLE_NAME='market_orders' THEN SELECT inventory_id INTO STRICT inv_id FROM public.stock_reservations WHERE id=NEW.reservation_id;
  ELSE inv_id:=NEW.inventory_id; END IF;
  SELECT reserved INTO STRICT cached FROM public.inventories WHERE id=inv_id;
  SELECT COALESCE(sum(quantity),0) INTO held FROM public.stock_reservations WHERE inventory_id=inv_id AND status='held';
  IF cached <> held THEN RAISE EXCEPTION 'Reservation cache mismatch' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.market_orders o JOIN public.stock_reservations r ON r.id=o.reservation_id JOIN public.inventories i ON i.id=r.inventory_id
    WHERE i.id=inv_id AND (o.seller_id<>i.character_id OR o.item_id<>i.item_id OR o.settlement_id<>i.settlement_id OR o.quantity<>r.quantity
      OR (o.status='open' AND r.status<>'held') OR (o.status='filled' AND r.status<>'consumed') OR (o.status='cancelled' AND r.status<>'released'))) THEN
    RAISE EXCEPTION 'Order/reservation mismatch' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER reservation_consistency AFTER INSERT OR UPDATE ON stock_reservations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_reservations();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER movement_reservation_consistency AFTER INSERT ON inventory_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_reservations();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER order_reservation_consistency AFTER INSERT OR UPDATE ON market_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_reservations();
--> statement-breakpoint
CREATE TRIGGER ledger_transactions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_transactions FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER inventory_operations_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_operations FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER inventory_movements_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON inventory_movements FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
REVOKE ALL ON FUNCTION aether_apply_ledger_entry(), aether_apply_inventory_movement() FROM PUBLIC;
