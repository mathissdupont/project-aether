-- Downgrade only without travel history. Keep all economic journals intact.
BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM journeys) OR EXISTS(SELECT 1 FROM inventory_operations WHERE kind='transport') THEN
 RAISE EXCEPTION 'Travel history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_guard_delivery_location(),aether_guard_character_location(),aether_guard_journey(),aether_guard_travel_cargo(),aether_journey_changed() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_journey(uuid);
ALTER TABLE inventory_operations DROP COLUMN transport_cargo_id;
DROP TABLE travel_cargo,journeys,travel_routes;
ALTER TABLE characters DROP COLUMN home_settlement_id;
ALTER TABLE inventory_operations DROP CONSTRAINT inventory_operation_kind;
ALTER TABLE inventory_operations ADD CONSTRAINT inventory_operation_kind CHECK(kind IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel'));
CREATE OR REPLACE FUNCTION aether_assert_production_job(p_job uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE j public.production_jobs%ROWTYPE; site public.production_sites%ROWTYPE; actor public.characters%ROWTYPE; recipe jsonb; speed integer; expected_status text; n integer;
BEGIN
 SELECT * INTO STRICT j FROM public.production_jobs WHERE id=p_job;
 SELECT * INTO STRICT site FROM public.production_sites WHERE id=j.site_id;
 SELECT * INTO STRICT actor FROM public.characters WHERE id=j.character_id;
 SELECT definition INTO STRICT recipe FROM public.production_recipes WHERE id=j.recipe_id AND version=j.recipe_version;
 SELECT w.speed INTO STRICT speed FROM public.worlds w WHERE w.id=site.world_id;
 IF j.definition<>recipe OR actor.world_id<>site.world_id OR actor.settlement_id<>site.settlement_id OR
   j.due_at<>j.started_at+make_interval(secs=>((recipe->>'durationGameSeconds')::integer*j.batches)::double precision/speed) THEN
   RAISE EXCEPTION 'Invalid production snapshot or location' USING ERRCODE='23514';
 END IF;
 IF j.status='completed' AND j.finished_at<j.due_at THEN RAISE EXCEPTION 'Production is not due' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM public.production_jobs WHERE site_id=j.site_id AND status='running')>site.capacity THEN
   RAISE EXCEPTION 'Production site capacity exceeded' USING ERRCODE='23514';
 END IF;
 expected_status:=CASE WHEN j.status='running' THEN 'held' WHEN j.status='completed' THEN 'consumed' ELSE 'released' END;
 SELECT count(*) INTO n FROM public.production_inputs WHERE job_id=j.id;
 IF n<>jsonb_array_length(recipe->'inputs') OR EXISTS(
   SELECT 1 FROM public.production_inputs pi JOIN public.stock_reservations r ON r.id=pi.reservation_id JOIN public.inventories i ON i.id=r.inventory_id
   LEFT JOIN jsonb_array_elements(recipe->'inputs') d ON d->>'itemId'=i.item_id::text
   WHERE pi.job_id=j.id AND (d IS NULL OR r.quantity<>(d->>'quantity')::bigint*j.batches OR i.character_id<>j.character_id OR i.settlement_id<>site.settlement_id OR r.status<>expected_status OR EXISTS(SELECT 1 FROM public.market_orders WHERE reservation_id=r.id))) THEN
   RAISE EXCEPTION 'Production input reservation mismatch' USING ERRCODE='23514';
 END IF;
 SELECT count(*) INTO n FROM public.production_outputs WHERE job_id=j.id;
 IF n<>jsonb_array_length(recipe->'outputs') OR EXISTS(
   SELECT 1 FROM public.production_outputs po JOIN public.inventories i ON i.id=po.inventory_id
   LEFT JOIN jsonb_array_elements(recipe->'outputs') d ON d->>'itemId'=i.item_id::text
   WHERE po.job_id=j.id AND (d IS NULL OR po.quantity<>(d->>'quantity')::bigint*j.batches OR i.character_id<>j.character_id OR i.settlement_id<>site.settlement_id OR po.status<>expected_status)) THEN
   RAISE EXCEPTION 'Production output reservation mismatch' USING ERRCODE='23514';
 END IF;
 SELECT count(*) INTO n FROM public.production_sources WHERE job_id=j.id;
 IF recipe->'source'='null'::jsonb THEN
   IF n<>0 THEN RAISE EXCEPTION 'Unexpected production source' USING ERRCODE='23514'; END IF;
 ELSE
   IF n<>1 OR EXISTS(SELECT 1 FROM public.production_sources ps JOIN public.resource_deposits r ON r.id=ps.resource_id
     LEFT JOIN public.items it ON it.id::text=recipe->'source'->>'itemId'
     JOIN public.settlements s ON s.id=site.settlement_id
     WHERE ps.job_id=j.id AND (ps.quantity<>(recipe->'source'->>'quantity')::bigint*j.batches OR ps.status<>expected_status OR r.province_id<>s.province_id OR it.id IS NULL OR r.resource<>it.name)) THEN
     RAISE EXCEPTION 'Production resource reservation mismatch' USING ERRCODE='23514';
   END IF;
 END IF;
 IF j.status<>'running' AND NOT EXISTS(SELECT 1 FROM public.inventory_operations WHERE id=j.result_operation_id AND production_job_id=j.id AND kind=CASE WHEN j.status='completed' THEN 'production-complete' ELSE 'production-cancel' END) THEN
   RAISE EXCEPTION 'Missing final production operation' USING ERRCODE='23514';
 END IF;
END; $$;
CREATE OR REPLACE FUNCTION aether_guard_production_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   PERFORM 1 FROM public.production_sites WHERE id=NEW.site_id FOR UPDATE;
 ELSE
   IF OLD.status<>'running' OR (to_jsonb(NEW)-ARRAY['status','attempts','last_error_code','next_attempt_at','finished_at','result_operation_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','attempts','last_error_code','next_attempt_at','finished_at','result_operation_id']) THEN
     RAISE EXCEPTION 'Production definition/history is immutable' USING ERRCODE='55000';
   END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION aether_validate_inventory_operation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op_id uuid; op public.inventory_operations%ROWTYPE; j public.production_jobs%ROWTYPE; n integer; item_count integer; total numeric; bad boolean;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN op_id:=NEW.id; ELSE op_id:=NEW.operation_id; END IF;
 SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=op_id;
 SELECT count(*),count(DISTINCT i.item_id),COALESCE(sum(m.delta),0) INTO n,item_count,total FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=op_id;
 IF op.kind LIKE 'production-%' THEN
   SELECT * INTO STRICT j FROM public.production_jobs WHERE id=op.production_job_id;
   PERFORM public.aether_assert_production_job(j.id);
   IF op.actor_id<>j.character_id OR n<>(jsonb_array_length(j.definition->'inputs')+jsonb_array_length(j.definition->'outputs')) OR
     (op.kind='production-hold' AND (j.status<>'running' OR j.created_in_xid<>op.created_in_xid)) OR
     (op.kind='production-complete' AND (j.status<>'completed' OR j.result_operation_id<>op.id)) OR
     (op.kind='production-cancel' AND (j.status NOT IN ('cancelled','failed') OR j.result_operation_id<>op.id)) THEN
     RAISE EXCEPTION 'Invalid production operation' USING ERRCODE='23514';
   END IF;
   IF EXISTS(SELECT 1 FROM public.production_inputs pi JOIN public.stock_reservations r ON r.id=pi.reservation_id WHERE pi.job_id=j.id AND NOT EXISTS(
     SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op.id AND m.inventory_id=r.inventory_id AND m.incoming_delta=0
     AND m.delta=CASE WHEN op.kind='production-complete' THEN -r.quantity ELSE 0 END
     AND m.reserved_delta=CASE WHEN op.kind='production-hold' THEN r.quantity ELSE -r.quantity END)) OR
   EXISTS(SELECT 1 FROM public.production_outputs po WHERE po.job_id=j.id AND NOT EXISTS(
     SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op.id AND m.inventory_id=po.inventory_id AND m.reserved_delta=0
     AND m.delta=CASE WHEN op.kind='production-complete' THEN po.quantity ELSE 0 END
     AND m.incoming_delta=CASE WHEN op.kind='production-hold' THEN po.quantity ELSE -po.quantity END)) THEN
     RAISE EXCEPTION 'Production movement does not match recipe' USING ERRCODE='23514';
   END IF;
   RETURN NULL;
 END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_movements WHERE operation_id=op.id AND incoming_delta<>0) THEN RAISE EXCEPTION 'Unexpected incoming capacity change' USING ERRCODE='23514'; END IF;
 IF op.kind IN ('transfer','trade') THEN
   IF n<>2 OR item_count<>1 OR total<>0 THEN RAISE EXCEPTION 'Unbalanced goods transfer' USING ERRCODE='23514'; END IF;
   SELECT EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op_id AND (m.delta=0 OR (op.kind='transfer' AND m.reserved_delta<>0) OR (op.kind='trade' AND m.reserved_delta<>CASE WHEN m.delta<0 THEN m.delta ELSE 0 END))) INTO bad;
 ELSIF op.kind='hold' THEN SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op_id AND (m.delta<>0 OR m.reserved_delta<=0)) INTO bad;
 ELSIF op.kind='release' THEN SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op_id AND (m.delta<>0 OR m.reserved_delta>=0)) INTO bad;
 ELSE SELECT n<1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op_id AND (m.delta<=0 OR m.reserved_delta<>0)) INTO bad;
 END IF;
 IF bad THEN RAISE EXCEPTION 'Invalid inventory operation' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;
CREATE OR REPLACE FUNCTION aether_assert_procurement_delivery(delivery_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
COMMIT;
