CREATE FUNCTION aether_assert_production_job(p_job uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
--> statement-breakpoint
CREATE FUNCTION aether_production_job_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE job_id_to_check uuid;
BEGIN
 IF TG_TABLE_NAME='production_jobs' THEN job_id_to_check:=NEW.id;
 ELSIF TG_TABLE_NAME='stock_reservations' THEN SELECT job_id INTO job_id_to_check FROM public.production_inputs WHERE reservation_id=NEW.id;
 ELSE job_id_to_check:=NEW.job_id; END IF;
 IF job_id_to_check IS NOT NULL THEN PERFORM public.aether_assert_production_job(job_id_to_check); END IF;
 RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER production_job_complete AFTER INSERT OR UPDATE ON production_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_production_job_changed();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER production_input_complete AFTER INSERT ON production_inputs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_production_job_changed();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER production_output_complete AFTER INSERT OR UPDATE ON production_outputs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_production_job_changed();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER production_source_complete AFTER INSERT OR UPDATE ON production_sources DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_production_job_changed();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER production_stock_complete AFTER UPDATE ON stock_reservations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_production_job_changed();
--> statement-breakpoint
CREATE FUNCTION aether_guard_production_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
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
--> statement-breakpoint
CREATE TRIGGER guard_production_job BEFORE INSERT OR UPDATE ON production_jobs FOR EACH ROW EXECUTE FUNCTION aether_guard_production_job();
--> statement-breakpoint
CREATE FUNCTION aether_guard_production_resource() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE capacity_limit bigint; used numeric;
BEGIN
 IF TG_OP='UPDATE' AND (OLD.status<>'held' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status')) THEN
   RAISE EXCEPTION 'Resource reservation is finalized' USING ERRCODE='55000';
 END IF;
 SELECT capacity INTO STRICT capacity_limit FROM public.resource_deposits WHERE id=NEW.resource_id FOR UPDATE;
 SELECT COALESCE(sum(quantity),0) INTO used FROM public.production_sources WHERE resource_id=NEW.resource_id AND status IN ('held','consumed') AND id<>NEW.id;
 IF NEW.status IN ('held','consumed') AND used+NEW.quantity>capacity_limit THEN RAISE EXCEPTION 'Resource capacity exceeded' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER guard_production_resource BEFORE INSERT OR UPDATE ON production_sources FOR EACH ROW EXECUTE FUNCTION aether_guard_production_resource();
--> statement-breakpoint
CREATE FUNCTION aether_guard_output_reservation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.status<>'held' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'Output reservation finalized' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER guard_output_reservation BEFORE UPDATE ON production_outputs FOR EACH ROW EXECUTE FUNCTION aether_guard_output_reservation();
--> statement-breakpoint
CREATE FUNCTION aether_validate_incoming() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE inv_id uuid; cached bigint; held numeric;
BEGIN
 inv_id:=NEW.inventory_id;
 SELECT incoming INTO STRICT cached FROM public.inventories WHERE id=inv_id;
 SELECT COALESCE(sum(quantity),0) INTO held FROM public.production_outputs WHERE inventory_id=inv_id AND status='held';
 IF cached<>held THEN RAISE EXCEPTION 'Incoming output capacity mismatch' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER incoming_output_consistency AFTER INSERT OR UPDATE ON production_outputs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_incoming();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER incoming_movement_consistency AFTER INSERT ON inventory_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_incoming();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_apply_inventory_movement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE operation public.inventory_operations%ROWTYPE; actor_world uuid; target_world uuid;
BEGIN
 SELECT * INTO STRICT operation FROM public.inventory_operations WHERE id=NEW.operation_id;
 IF operation.created_in_xid<>txid_current() THEN RAISE EXCEPTION 'Inventory operation finalized' USING ERRCODE='23514'; END IF;
 IF operation.kind='issuance' AND session_user='aether_app' THEN RAISE EXCEPTION 'Runtime cannot issue goods' USING ERRCODE='42501'; END IF;
 SELECT world_id INTO STRICT actor_world FROM public.characters WHERE id=operation.actor_id;
 SELECT c.world_id INTO STRICT target_world FROM public.inventories i JOIN public.characters c ON c.id=i.character_id WHERE i.id=NEW.inventory_id;
 IF actor_world<>target_world THEN RAISE EXCEPTION 'World mismatch' USING ERRCODE='23514'; END IF;
 UPDATE public.inventories SET quantity=quantity+NEW.delta,reserved=reserved+NEW.reserved_delta,incoming=incoming+NEW.incoming_delta WHERE id=NEW.inventory_id;
 RETURN NEW;
END; $$;
--> statement-breakpoint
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
--> statement-breakpoint
CREATE TRIGGER production_recipes_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON production_recipes FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER production_jobs_no_delete BEFORE DELETE OR TRUNCATE ON production_jobs FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER production_inputs_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON production_inputs FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER production_outputs_no_delete BEFORE DELETE OR TRUNCATE ON production_outputs FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER production_sources_no_delete BEFORE DELETE OR TRUNCATE ON production_sources FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
REVOKE ALL ON FUNCTION aether_guard_production_job(),aether_guard_production_resource() FROM PUBLIC;
