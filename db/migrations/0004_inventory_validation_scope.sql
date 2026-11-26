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
