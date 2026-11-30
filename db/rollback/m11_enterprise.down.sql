BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM construction_projects) OR EXISTS(SELECT 1 FROM production_jobs WHERE organization_id IS NOT NULL) OR EXISTS(SELECT 1 FROM market_orders WHERE seller_organization_id IS NOT NULL OR buyer_organization_id IS NOT NULL) OR EXISTS(SELECT 1 FROM inventory_movements m JOIN inventories i ON i.id=m.inventory_id WHERE i.organization_id IS NOT NULL) THEN RAISE EXCEPTION 'Enterprise history exists; use a forward repair or verified backup'; END IF;END $$;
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
CREATE OR REPLACE FUNCTION aether_validate_reservations() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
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
CREATE OR REPLACE FUNCTION aether_validate_organization_money() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE posting_id uuid; posting public.ledger_transactions%ROWTYPE; action_id uuid;
BEGIN
 IF TG_TABLE_NAME='organization_actions' THEN IF NEW.type IN ('deposit','payment') THEN PERFORM public.aether_assert_organization_payment(NEW.id); END IF; RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN posting_id:=NEW.transaction_id; ELSE posting_id:=NEW.id; END IF;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=posting_id;
 IF posting.kind='organization' OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=posting.id AND a.kind='organization') THEN
  SELECT id INTO STRICT action_id FROM public.organization_actions WHERE transaction_id=posting.id; PERFORM public.aether_assert_organization_payment(action_id);
 END IF; RETURN NULL;
END; $$;
CREATE OR REPLACE FUNCTION aether_assert_civic_money(receipt_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.civic_cash_movements%ROWTYPE; c public.local_councils%ROWTYPE; t public.ledger_transactions%ROWTYPE; treasury uuid; other_account uuid; direction integer; o public.market_orders%ROWTYPE;
BEGIN
 SELECT * INTO STRICT r FROM public.civic_cash_movements WHERE id=receipt_id; SELECT * INTO STRICT c FROM public.local_councils WHERE id=r.council_id; SELECT id INTO STRICT treasury FROM public.ledger_accounts WHERE council_id=c.id;
 SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=r.transaction_id;
 direction:=CASE WHEN r.kind='public-works' THEN -1 ELSE 1 END;
 IF r.kind='contribution' THEN SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=r.actor_id;
 ELSIF r.kind='sales-tax' THEN SELECT * INTO STRICT o FROM public.market_orders WHERE id=r.order_id; SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=o.seller_id;
  IF o.buyer_id<>r.actor_id OR NOT EXISTS(SELECT 1 FROM public.civic_market_levies WHERE order_id=o.id AND council_id=c.id AND amount=r.amount) THEN RAISE EXCEPTION 'Invalid tax receipt' USING ERRCODE='23514'; END IF;
 ELSE SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=c.contractor_id;
  IF r.actor_id<>c.contractor_id OR NOT EXISTS(SELECT 1 FROM public.civic_proposals WHERE id=r.proposal_id AND council_id=c.id AND status='enacted' AND kind='workshop-expansion' AND cost=r.amount AND finished_in_xid=r.created_in_xid) THEN RAISE EXCEPTION 'Invalid public works receipt' USING ERRCODE='23514'; END IF;
 END IF;
 IF t.kind<>'civic' OR t.actor_id<>r.actor_id OR t.created_in_xid<>r.created_in_xid OR t.reference<>'civic:'||r.id::text OR t.metadata->>'councilId' IS DISTINCT FROM c.id::text OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=treasury AND delta=direction*r.amount) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=other_account AND delta=-direction*r.amount) THEN RAISE EXCEPTION 'Invalid civic money journal' USING ERRCODE='23514'; END IF;
END; $$;
CREATE OR REPLACE FUNCTION aether_validate_inventory_operation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op_id uuid; op public.inventory_operations%ROWTYPE; j public.production_jobs%ROWTYPE; n integer; item_count integer; total numeric; bad boolean;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN op_id:=NEW.id; ELSE op_id:=NEW.operation_id; END IF;
 SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=op_id;
 SELECT count(*),count(DISTINCT i.item_id),COALESCE(sum(m.delta),0) INTO n,item_count,total FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=op_id;
 IF op.kind='transport' THEN
   PERFORM public.aether_assert_journey((SELECT journey_id FROM public.travel_cargo WHERE id=op.transport_cargo_id));
   RETURN NULL;
 END IF;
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
CREATE OR REPLACE FUNCTION aether_assert_civic_proposal(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.civic_proposals%ROWTYPE; c public.local_councils%ROWTYPE; speed integer; yes_count integer; no_count integer; votes_count integer; approved boolean;
BEGIN
 SELECT * INTO STRICT p FROM public.civic_proposals WHERE id=p_id; SELECT * INTO STRICT c FROM public.local_councils WHERE id=p.council_id;
 SELECT w.speed INTO speed FROM public.worlds w WHERE w.id=c.world_id;
 IF (p.kind='market-tax' AND p.rate_bps IS NULL) OR (p.kind='workshop-expansion' AND p.target_capacity IS NULL) OR (p.status<>'open' AND p.finished_at IS NULL) THEN RAISE EXCEPTION 'Missing civic definition or finalization' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM public.civic_electors WHERE proposal_id=p.id)<>p.eligible_count OR p.due_at<>p.started_at+make_interval(secs=>720.0/speed) THEN RAISE EXCEPTION 'Invalid electorate or ballot duration' USING ERRCODE='23514'; END IF;
 SELECT count(*) FILTER(WHERE choice='yes'),count(*) FILTER(WHERE choice='no'),count(*) INTO yes_count,no_count,votes_count FROM public.civic_votes WHERE proposal_id=p.id;
 approved:=votes_count>=ceil(p.eligible_count/2.0) AND yes_count>no_count;
 IF (p.status IN ('enacted','blocked') AND NOT approved) OR (p.status='rejected' AND approved) THEN RAISE EXCEPTION 'Ballot outcome does not match votes' USING ERRCODE='23514'; END IF;
 IF p.status='enacted' AND p.finished_in_xid=txid_current() THEN
  IF c.revision<>p.base_revision+1 OR (p.kind='market-tax' AND c.tax_rate_bps<>p.rate_bps) OR (p.kind='workshop-expansion' AND NOT EXISTS(SELECT 1 FROM public.production_sites WHERE settlement_id=c.settlement_id AND capacity=p.target_capacity)) THEN RAISE EXCEPTION 'Enacted policy was not applied' USING ERRCODE='23514'; END IF;
  IF p.kind='workshop-expansion' AND NOT EXISTS(SELECT 1 FROM public.civic_cash_movements WHERE proposal_id=p.id AND kind='public-works' AND amount=p.cost AND created_in_xid=p.finished_in_xid) THEN RAISE EXCEPTION 'Expansion requires real payment' USING ERRCODE='23514'; END IF;
 END IF;
END; $$;
CREATE OR REPLACE FUNCTION aether_guard_local_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['tax_rate_bps','revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['tax_rate_bps','revision']) OR NEW.revision<>OLD.revision+1 OR NOT EXISTS(SELECT 1 FROM public.civic_proposals WHERE council_id=OLD.id AND status='enacted' AND base_revision=OLD.revision AND finished_in_xid=txid_current() AND ((kind='market-tax' AND rate_bps=NEW.tax_rate_bps) OR (kind='workshop-expansion' AND NEW.tax_rate_bps=OLD.tax_rate_bps))) THEN RAISE EXCEPTION 'Policy requires an enacted ballot' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION aether_validate_civic_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN
 IF TG_TABLE_NAME='civic_cash_movements' THEN PERFORM public.aether_assert_civic_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='state') THEN SELECT id INTO STRICT r_id FROM public.state_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_state_money(r_id); RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='civic') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='civic') THEN SELECT id INTO STRICT r_id FROM public.civic_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_civic_money(r_id); END IF; RETURN NULL;
END; $$;
CREATE OR REPLACE FUNCTION aether_guard_public_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.capacity<>OLD.capacity AND (NEW.capacity<>OLD.capacity+1 OR NEW.capacity>4 OR NOT EXISTS(SELECT 1 FROM public.civic_proposals p JOIN public.local_councils c ON c.id=p.council_id WHERE c.settlement_id=OLD.settlement_id AND p.kind='workshop-expansion' AND p.status='enacted' AND p.target_capacity=NEW.capacity AND p.finished_in_xid=txid_current())) THEN RAISE EXCEPTION 'Capacity change requires public works' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
DROP TRIGGER public_capacity_guard ON production_sites;
DROP FUNCTION aether_guard_company_order(),aether_guard_company_job(),aether_validate_company_stock(),aether_guard_company_closure(),aether_construction_changed(),aether_construction_money_changed(),aether_guard_construction(),aether_guard_construction_worker() CASCADE;
DROP FUNCTION aether_company_permission(uuid,uuid,boolean,boolean),aether_assert_enterprise_trade(uuid),aether_assert_construction_stock(uuid),aether_assert_construction_money(uuid),aether_assert_construction(uuid) CASCADE;
DELETE FROM ledger_accounts WHERE kind='construction';
ALTER TABLE ledger_accounts DROP COLUMN project_id;
ALTER TABLE inventory_operations DROP COLUMN construction_project_id;
DROP TABLE construction_payments,construction_materials,construction_projects;
DELETE FROM inventories WHERE organization_id IS NOT NULL;
ALTER TABLE inventories DROP COLUMN organization_id;
ALTER TABLE inventories ALTER COLUMN character_id SET NOT NULL;
ALTER TABLE production_jobs DROP COLUMN organization_id;
ALTER TABLE production_sites DROP COLUMN workshop_built;
ALTER TABLE market_orders DROP COLUMN seller_organization_id,DROP COLUMN buyer_organization_id;
ALTER TABLE inventory_operations DROP COLUMN market_order_id;
ALTER TABLE ledger_accounts DROP CONSTRAINT IF EXISTS ledger_account_kind;
ALTER TABLE ledger_transactions DROP CONSTRAINT ledger_transaction_kind;
ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_account_kind CHECK ((((("ledger_accounts"."kind"='character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL)) AND "ledger_accounts"."council_id" IS NULL) OR ("ledger_accounts"."kind"='civic' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NOT NULL)) AND "ledger_accounts"."state_id" IS NULL OR ("ledger_accounts"."kind"='state' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NULL AND "ledger_accounts"."state_id" IS NOT NULL));
ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transaction_kind CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement','organization','civic','state'));
ALTER TABLE inventory_operations DROP CONSTRAINT inventory_operation_kind;
ALTER TABLE inventory_operations ADD CONSTRAINT inventory_operation_kind CHECK ("inventory_operations"."kind" IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel','transport'));
ALTER TABLE civic_proposals DROP CONSTRAINT civic_proposal_definition;
ALTER TABLE civic_proposals ADD CONSTRAINT civic_proposal_definition CHECK (length("civic_proposals"."title") BETWEEN 8 AND 120 AND "civic_proposals"."eligible_count">0 AND "civic_proposals"."base_revision">=0 AND (("civic_proposals"."kind"='market-tax' AND "civic_proposals"."rate_bps" BETWEEN 0 AND 1000 AND "civic_proposals"."rate_bps"%100=0 AND "civic_proposals"."target_capacity" IS NULL AND "civic_proposals"."cost"=0) OR ("civic_proposals"."kind"='workshop-expansion' AND "civic_proposals"."rate_bps" IS NULL AND "civic_proposals"."target_capacity" IN (3,4) AND "civic_proposals"."cost"=("civic_proposals"."target_capacity"-2)*80)));
ALTER TABLE civic_proposals DROP CONSTRAINT civic_required_fields;
ALTER TABLE civic_proposals ADD CONSTRAINT civic_required_fields CHECK (("civic_proposals"."kind"<>'market-tax' OR "civic_proposals"."rate_bps" IS NOT NULL) AND ("civic_proposals"."kind"<>'workshop-expansion' OR "civic_proposals"."target_capacity" IS NOT NULL) AND ("civic_proposals"."status"='open' OR "civic_proposals"."finished_at" IS NOT NULL) AND ("civic_proposals"."status"<>'failed' OR "civic_proposals"."attempts"=5));
CREATE TRIGGER public_capacity_guard BEFORE UPDATE OF capacity ON production_sites FOR EACH ROW EXECUTE FUNCTION aether_guard_public_capacity();
COMMIT;
