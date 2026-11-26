-- Physical downgrade is only safe before any M3 production history has been written.
-- With jobs/history present, use a backup or a forward repair instead; do not erase journals.
BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM production_jobs) THEN RAISE EXCEPTION 'M3 production history exists; use a backup or a forward migration'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_production_job_changed(),aether_guard_production_job(),aether_guard_production_resource(),aether_guard_output_reservation(),aether_validate_incoming() CASCADE;
DROP FUNCTION IF EXISTS aether_assert_production_job(uuid);
ALTER TABLE inventory_operations DROP COLUMN production_job_id;
DROP TABLE production_inputs,production_outputs,production_sources,production_jobs,production_sites,production_recipes;
ALTER TABLE inventory_movements DROP COLUMN incoming_delta;
ALTER TABLE inventories DROP COLUMN incoming;


CREATE OR REPLACE FUNCTION aether_apply_inventory_movement() RETURNS trigger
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
CREATE OR REPLACE FUNCTION aether_validate_inventory_operation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_operation_id uuid; operation_kind text; n integer; item_count integer; total numeric; bad boolean;
BEGIN
  IF TG_TABLE_NAME='inventory_operations' THEN v_operation_id:=NEW.id; ELSE v_operation_id:=NEW.operation_id; END IF;
  SELECT kind INTO STRICT operation_kind FROM public.inventory_operations WHERE id=v_operation_id;
  SELECT count(*), count(DISTINCT i.item_id), COALESCE(sum(m.delta),0) INTO n,item_count,total
    FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=v_operation_id;
  IF operation_kind IN ('transfer','trade') THEN
    IF n<>2 OR item_count<>1 OR total<>0 THEN RAISE EXCEPTION 'Unbalanced goods transfer' USING ERRCODE='23514'; END IF;
    SELECT EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=v_operation_id AND
      (m.delta=0 OR (operation_kind='transfer' AND m.reserved_delta<>0) OR
      (operation_kind='trade' AND m.reserved_delta <> CASE WHEN m.delta<0 THEN m.delta ELSE 0 END))) INTO bad;
  ELSIF operation_kind='hold' THEN
    SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=v_operation_id AND (m.delta<>0 OR m.reserved_delta<=0)) INTO bad;
  ELSIF operation_kind='release' THEN
    SELECT n<>1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=v_operation_id AND (m.delta<>0 OR m.reserved_delta>=0)) INTO bad;
  ELSE
    SELECT n<1 OR EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=v_operation_id AND (m.delta<=0 OR m.reserved_delta<>0)) INTO bad;
  END IF;
  IF bad THEN RAISE EXCEPTION 'Invalid inventory operation' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END; $$;
ALTER TABLE inventory_operations DROP CONSTRAINT inventory_operation_kind;
ALTER TABLE inventory_operations ADD CONSTRAINT inventory_operation_kind CHECK (kind IN ('transfer','trade','hold','release','issuance'));
ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movement_nonzero CHECK (delta<>0 OR reserved_delta<>0);
COMMIT;
