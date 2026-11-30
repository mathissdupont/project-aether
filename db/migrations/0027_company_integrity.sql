CREATE OR REPLACE FUNCTION aether_apply_inventory_movement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE operation public.inventory_operations%ROWTYPE; actor_world uuid; target_world uuid;
BEGIN
 SELECT * INTO STRICT operation FROM public.inventory_operations WHERE id=NEW.operation_id;
 IF operation.created_in_xid<>txid_current() THEN RAISE EXCEPTION 'Inventory operation finalized' USING ERRCODE='23514'; END IF;
 IF operation.kind='issuance' AND session_user='aether_app' THEN RAISE EXCEPTION 'Runtime cannot issue goods' USING ERRCODE='42501'; END IF;
 SELECT world_id INTO STRICT actor_world FROM public.characters WHERE id=operation.actor_id;
 SELECT COALESCE(c.world_id,o.world_id) INTO STRICT target_world FROM public.inventories i LEFT JOIN public.characters c ON c.id=i.character_id LEFT JOIN public.organizations o ON o.id=i.organization_id WHERE i.id=NEW.inventory_id;
 IF actor_world<>target_world THEN RAISE EXCEPTION 'World mismatch' USING ERRCODE='23514'; END IF;
 UPDATE public.inventories SET quantity=quantity+NEW.delta,reserved=reserved+NEW.reserved_delta,incoming=incoming+NEW.incoming_delta WHERE id=NEW.inventory_id;
 RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_assert_production_job(p_job uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE j public.production_jobs%ROWTYPE; site public.production_sites%ROWTYPE; actor public.characters%ROWTYPE; recipe jsonb; speed integer; expected_status text; n integer;
BEGIN
 SELECT * INTO STRICT j FROM public.production_jobs WHERE id=p_job;
 SELECT * INTO STRICT site FROM public.production_sites WHERE id=j.site_id;
 SELECT * INTO STRICT actor FROM public.characters WHERE id=j.character_id;
 SELECT definition INTO STRICT recipe FROM public.production_recipes WHERE id=j.recipe_id AND version=j.recipe_version;
 SELECT w.speed INTO STRICT speed FROM public.worlds w WHERE w.id=site.world_id;
 IF j.definition<>recipe OR actor.world_id<>site.world_id OR (j.status='running' AND (actor.settlement_id<>site.settlement_id OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=actor.id AND status='travelling'))) OR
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
   WHERE pi.job_id=j.id AND (d IS NULL OR r.quantity<>(d->>'quantity')::bigint*j.batches OR (i.organization_id IS DISTINCT FROM j.organization_id OR (j.organization_id IS NULL AND i.character_id IS DISTINCT FROM j.character_id)) OR i.settlement_id<>site.settlement_id OR r.status<>expected_status OR EXISTS(SELECT 1 FROM public.market_orders WHERE reservation_id=r.id))) THEN
   RAISE EXCEPTION 'Production input reservation mismatch' USING ERRCODE='23514';
 END IF;
 SELECT count(*) INTO n FROM public.production_outputs WHERE job_id=j.id;
 IF n<>jsonb_array_length(recipe->'outputs') OR EXISTS(
   SELECT 1 FROM public.production_outputs po JOIN public.inventories i ON i.id=po.inventory_id
   LEFT JOIN jsonb_array_elements(recipe->'outputs') d ON d->>'itemId'=i.item_id::text
   WHERE po.job_id=j.id AND (d IS NULL OR po.quantity<>(d->>'quantity')::bigint*j.batches OR (i.organization_id IS DISTINCT FROM j.organization_id OR (j.organization_id IS NULL AND i.character_id IS DISTINCT FROM j.character_id)) OR i.settlement_id<>site.settlement_id OR po.status<>expected_status)) THEN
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
CREATE OR REPLACE FUNCTION aether_validate_reservations() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE inv_id uuid; cached bigint; held numeric;
BEGIN
  IF TG_TABLE_NAME='market_orders' THEN SELECT inventory_id INTO STRICT inv_id FROM public.stock_reservations WHERE id=NEW.reservation_id;
  ELSE inv_id:=NEW.inventory_id; END IF;
  SELECT reserved INTO STRICT cached FROM public.inventories WHERE id=inv_id;
  SELECT COALESCE(sum(quantity),0) INTO held FROM public.stock_reservations WHERE inventory_id=inv_id AND status='held';
  IF cached <> held THEN RAISE EXCEPTION 'Reservation cache mismatch' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.market_orders o JOIN public.stock_reservations r ON r.id=o.reservation_id JOIN public.inventories i ON i.id=r.inventory_id
    WHERE i.id=inv_id AND ((o.seller_organization_id IS DISTINCT FROM i.organization_id OR (o.seller_organization_id IS NULL AND o.seller_id IS DISTINCT FROM i.character_id)) OR o.item_id<>i.item_id OR o.settlement_id<>i.settlement_id OR o.quantity<>r.quantity
      OR (o.status='open' AND r.status<>'held') OR (o.status='filled' AND r.status<>'consumed') OR (o.status='cancelled' AND r.status<>'released'))) THEN
    RAISE EXCEPTION 'Order/reservation mismatch' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_validate_organization_money() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE posting_id uuid; posting public.ledger_transactions%ROWTYPE; action_id uuid;
BEGIN
 IF TG_TABLE_NAME='organization_actions' THEN IF NEW.type IN ('deposit','payment') THEN PERFORM public.aether_assert_organization_payment(NEW.id); END IF; RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN posting_id:=NEW.transaction_id; ELSE posting_id:=NEW.id; END IF;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=posting_id;
 IF posting.kind='trade' AND EXISTS(SELECT 1 FROM public.market_orders WHERE transaction_id=posting.id AND (seller_organization_id IS NOT NULL OR buyer_organization_id IS NOT NULL)) THEN PERFORM public.aether_assert_enterprise_trade(posting.id); RETURN NULL; END IF;
 IF posting.kind='civic' THEN PERFORM public.aether_assert_civic_money((SELECT id FROM public.civic_cash_movements WHERE transaction_id=posting.id)); RETURN NULL; END IF;
 IF posting.kind='organization' OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=posting.id AND a.kind='organization') THEN
  SELECT id INTO STRICT action_id FROM public.organization_actions WHERE transaction_id=posting.id; PERFORM public.aether_assert_organization_payment(action_id);
 END IF; RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_assert_civic_money(receipt_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.civic_cash_movements%ROWTYPE; c public.local_councils%ROWTYPE; t public.ledger_transactions%ROWTYPE; treasury uuid; other_account uuid; direction integer; o public.market_orders%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM public.civic_cash_movements WHERE id=receipt_id; SELECT * INTO STRICT c FROM public.local_councils WHERE id=r.council_id; SELECT id INTO STRICT treasury FROM public.ledger_accounts WHERE council_id=c.id;
 SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=r.transaction_id;
 direction:=CASE WHEN r.kind='public-works' THEN -1 ELSE 1 END;
 IF r.kind='contribution' THEN SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=r.actor_id;
 ELSIF r.kind='sales-tax' THEN SELECT * INTO STRICT o FROM public.market_orders WHERE id=r.order_id; SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE (o.seller_organization_id IS NULL AND character_id=o.seller_id) OR organization_id=o.seller_organization_id;
  IF o.buyer_id<>r.actor_id OR NOT EXISTS(SELECT 1 FROM public.civic_market_levies WHERE order_id=o.id AND council_id=c.id AND amount=r.amount) THEN RAISE EXCEPTION 'Invalid tax receipt' USING ERRCODE='23514'; END IF;
 ELSE SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=c.contractor_id;
  IF r.actor_id<>c.contractor_id OR NOT EXISTS(SELECT 1 FROM public.civic_proposals WHERE id=r.proposal_id AND council_id=c.id AND status='enacted' AND kind='workshop-expansion' AND cost=r.amount AND finished_in_xid=r.created_in_xid) THEN RAISE EXCEPTION 'Invalid public works receipt' USING ERRCODE='23514'; END IF;
 END IF;
 IF t.kind<>'civic' OR t.actor_id<>r.actor_id OR t.created_in_xid<>r.created_in_xid OR t.reference<>'civic:'||r.id::text OR t.metadata->>'councilId' IS DISTINCT FROM c.id::text OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=treasury AND delta=direction*r.amount) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=other_account AND delta=-direction*r.amount) THEN RAISE EXCEPTION 'Invalid civic money journal' USING ERRCODE='23514'; END IF;
END; $$;
--> statement-breakpoint
CREATE FUNCTION aether_company_permission(org uuid,actor uuid,manage boolean,local_required boolean DEFAULT true) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public.organizations o JOIN public.organization_memberships m ON m.organization_id=o.id JOIN public.characters c ON c.id=m.character_id WHERE o.id=org AND o.kind='company' AND o.status='active' AND m.character_id=actor AND m.status='active' AND c.status='active' AND c.world_id=o.world_id AND (NOT manage OR m.role IN ('owner','steward')) AND (NOT local_required OR c.settlement_id=o.settlement_id) AND NOT EXISTS(SELECT 1 FROM public.journeys WHERE character_id=c.id AND status='travelling'));
$$;
CREATE FUNCTION aether_assert_enterprise_trade(t_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE o public.market_orders%ROWTYPE; t public.ledger_transactions%ROWTYPE; buyer uuid; seller uuid; src uuid; dst uuid;
BEGIN
 SELECT * INTO STRICT o FROM public.market_orders WHERE transaction_id=t_id;SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=t_id;
 SELECT id INTO STRICT buyer FROM public.ledger_accounts WHERE (o.buyer_organization_id IS NULL AND character_id=o.buyer_id) OR organization_id=o.buyer_organization_id;
 SELECT id INTO STRICT seller FROM public.ledger_accounts WHERE (o.seller_organization_id IS NULL AND character_id=o.seller_id) OR organization_id=o.seller_organization_id;
 SELECT r.inventory_id INTO STRICT src FROM public.stock_reservations r WHERE r.id=o.reservation_id;
 SELECT id INTO STRICT dst FROM public.inventories WHERE item_id=o.item_id AND settlement_id=o.settlement_id AND ((o.buyer_organization_id IS NULL AND character_id=o.buyer_id) OR organization_id=o.buyer_organization_id);
 IF o.status<>'filled' OR t.kind<>'trade' OR t.actor_id IS DISTINCT FROM o.buyer_id OR buyer=seller OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=buyer AND delta=-o.quantity*o.unit_price) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=seller AND delta=o.quantity*o.unit_price) OR NOT EXISTS(SELECT 1 FROM public.inventory_operations WHERE id=t.id AND kind='trade' AND created_in_xid=t.created_in_xid) OR (SELECT count(*) FROM public.inventory_movements WHERE operation_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.inventory_movements WHERE operation_id=t.id AND inventory_id=src AND delta=-o.quantity AND reserved_delta=-o.quantity) OR NOT EXISTS(SELECT 1 FROM public.inventory_movements WHERE operation_id=t.id AND inventory_id=dst AND delta=o.quantity AND reserved_delta=0) THEN RAISE EXCEPTION 'Company sale requires exact money and goods' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_guard_company_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND (OLD.status<>'open' OR (to_jsonb(NEW)-ARRAY['status','buyer_id','buyer_organization_id','transaction_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','buyer_id','buyer_organization_id','transaction_id'])) THEN RAISE EXCEPTION 'Market order history is immutable' USING ERRCODE='55000'; END IF;
 IF TG_OP='INSERT' AND NEW.seller_organization_id IS NOT NULL AND NOT public.aether_company_permission(NEW.seller_organization_id,NEW.seller_id,true) THEN RAISE EXCEPTION 'Company sale permission required' USING ERRCODE='23514'; END IF;
 IF NEW.buyer_organization_id IS NOT NULL AND (NEW.status<>'filled' OR NOT public.aether_company_permission(NEW.buyer_organization_id,NEW.buyer_id,true)) THEN RAISE EXCEPTION 'Company purchase permission required' USING ERRCODE='23514'; END IF;RETURN NEW;
END; $$;
CREATE TRIGGER company_order_guard BEFORE INSERT OR UPDATE ON market_orders FOR EACH ROW EXECUTE FUNCTION aether_guard_company_order();
CREATE FUNCTION aether_guard_company_job() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.organization_id IS NOT NULL AND NOT public.aether_company_permission(NEW.organization_id,NEW.character_id,true) THEN RAISE EXCEPTION 'Company production permission required' USING ERRCODE='23514'; END IF;RETURN NEW; END; $$;
CREATE TRIGGER company_job_guard BEFORE INSERT ON production_jobs FOR EACH ROW EXECUTE FUNCTION aether_guard_company_job();
CREATE FUNCTION aether_validate_company_stock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op public.inventory_operations%ROWTYPE; i public.inventories%ROWTYPE; m public.inventory_movements%ROWTYPE; order_row public.market_orders%ROWTYPE; org uuid;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=NEW.id; ELSE SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=NEW.operation_id; END IF;
 FOR m IN SELECT im.* FROM public.inventory_movements im JOIN public.inventories inv ON inv.id=im.inventory_id WHERE im.operation_id=op.id AND inv.organization_id IS NOT NULL LOOP
  SELECT * INTO STRICT i FROM public.inventories WHERE id=m.inventory_id;org:=i.organization_id;
  IF op.kind LIKE 'production-%' THEN
   IF NOT EXISTS(SELECT 1 FROM public.production_jobs WHERE id=op.production_job_id AND organization_id=org) THEN RAISE EXCEPTION 'Company production stock mismatch' USING ERRCODE='23514'; END IF;
  ELSIF op.kind='transfer' THEN
   IF NOT public.aether_company_permission(org,op.actor_id,m.delta<0) OR NOT EXISTS(SELECT 1 FROM public.inventory_movements x JOIN public.inventories y ON y.id=x.inventory_id JOIN public.organizations o ON o.id=org WHERE x.operation_id=op.id AND y.character_id=op.actor_id AND y.item_id=i.item_id AND y.settlement_id=i.settlement_id AND i.settlement_id=o.settlement_id AND x.delta=-m.delta) THEN RAISE EXCEPTION 'Company goods require an authorized exact personal transfer' USING ERRCODE='23514'; END IF;
  ELSIF op.kind='hold' THEN
   IF NOT EXISTS(SELECT 1 FROM public.market_orders WHERE id=op.id AND seller_organization_id=org AND seller_id=op.actor_id AND status='open' AND quantity=m.reserved_delta) OR NOT public.aether_company_permission(org,op.actor_id,true) THEN RAISE EXCEPTION 'Company hold requires authorized order' USING ERRCODE='23514'; END IF;
  ELSIF op.kind='release' THEN
   SELECT * INTO STRICT order_row FROM public.market_orders WHERE id=op.market_order_id;
   IF order_row.status<>'cancelled' OR order_row.seller_organization_id IS DISTINCT FROM org OR m.reserved_delta<>-order_row.quantity OR NOT public.aether_company_permission(org,op.actor_id,true) THEN RAISE EXCEPTION 'Company release requires cancelled authorized order' USING ERRCODE='23514'; END IF;
  ELSIF op.kind='trade' THEN PERFORM public.aether_assert_enterprise_trade(op.id);
  ELSE RAISE EXCEPTION 'Unsupported company stock operation' USING ERRCODE='23514'; END IF;
 END LOOP;RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER company_stock_operation_complete AFTER INSERT ON inventory_operations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_company_stock();
CREATE CONSTRAINT TRIGGER company_stock_movement_complete AFTER INSERT ON inventory_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_company_stock();
CREATE FUNCTION aether_guard_company_closure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status='closed' AND (EXISTS(SELECT 1 FROM public.inventories WHERE organization_id=NEW.id AND (quantity<>0 OR reserved<>0 OR incoming<>0)) OR EXISTS(SELECT 1 FROM public.production_jobs WHERE organization_id=NEW.id AND status='running') OR EXISTS(SELECT 1 FROM public.market_orders WHERE seller_organization_id=NEW.id AND status='open')) THEN RAISE EXCEPTION 'Company has goods or unfinished work' USING ERRCODE='23514'; END IF;RETURN NEW;END; $$;
CREATE TRIGGER company_closure_guard BEFORE UPDATE OF status ON organizations FOR EACH ROW EXECUTE FUNCTION aether_guard_company_closure();
