CREATE OR REPLACE FUNCTION aether_validate_inventory_operation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op_id uuid; op public.inventory_operations%ROWTYPE; j public.production_jobs%ROWTYPE; n integer; item_count integer; total numeric; bad boolean;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN op_id:=NEW.id; ELSE op_id:=NEW.operation_id; END IF;
 SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=op_id;
 SELECT count(*),count(DISTINCT i.item_id),COALESCE(sum(m.delta),0) INTO n,item_count,total FROM public.inventory_movements m JOIN public.inventories i ON i.id=m.inventory_id WHERE m.operation_id=op_id;
 IF op.kind LIKE 'construction-%' THEN PERFORM public.aether_assert_construction_stock(op.id); RETURN NULL; END IF;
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
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_validate_company_stock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op public.inventory_operations%ROWTYPE; i public.inventories%ROWTYPE; m public.inventory_movements%ROWTYPE; order_row public.market_orders%ROWTYPE; org uuid;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=NEW.id; ELSE SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=NEW.operation_id; END IF;
 FOR m IN SELECT im.* FROM public.inventory_movements im JOIN public.inventories inv ON inv.id=im.inventory_id WHERE im.operation_id=op.id AND inv.organization_id IS NOT NULL LOOP
  SELECT * INTO STRICT i FROM public.inventories WHERE id=m.inventory_id;org:=i.organization_id;
  IF op.kind LIKE 'construction-%' THEN PERFORM public.aether_assert_construction_stock(op.id);
  ELSIF op.kind LIKE 'production-%' THEN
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
--> statement-breakpoint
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
  IF p.kind='workshop-building' AND NOT EXISTS(SELECT 1 FROM public.construction_projects WHERE proposal_id=p.id AND council_id=p.council_id AND target_capacity=p.target_capacity AND cost=p.cost AND created_in_xid=p.finished_in_xid) THEN RAISE EXCEPTION 'Building requires a project' USING ERRCODE='23514'; END IF;
  IF p.kind='workshop-expansion' AND NOT EXISTS(SELECT 1 FROM public.civic_cash_movements WHERE proposal_id=p.id AND kind='public-works' AND amount=p.cost AND created_in_xid=p.finished_in_xid) THEN RAISE EXCEPTION 'Expansion requires real payment' USING ERRCODE='23514'; END IF;
 END IF;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_guard_local_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['tax_rate_bps','revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['tax_rate_bps','revision']) OR NEW.revision<>OLD.revision+1 OR NOT EXISTS(SELECT 1 FROM public.civic_proposals WHERE council_id=OLD.id AND status='enacted' AND base_revision=OLD.revision AND finished_in_xid=txid_current() AND ((kind='market-tax' AND rate_bps=NEW.tax_rate_bps) OR (kind IN ('workshop-expansion','workshop-building') AND NEW.tax_rate_bps=OLD.tax_rate_bps))) THEN RAISE EXCEPTION 'Policy requires an enacted ballot' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_validate_civic_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN
 IF TG_TABLE_NAME='civic_cash_movements' THEN PERFORM public.aether_assert_civic_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='construction') THEN PERFORM public.aether_assert_construction_money((SELECT id FROM public.construction_payments WHERE transaction_id=t_id)); RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='state') THEN SELECT id INTO STRICT r_id FROM public.state_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_state_money(r_id); RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='civic') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='civic') THEN SELECT id INTO STRICT r_id FROM public.civic_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_civic_money(r_id); END IF; RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_validate_organization_money() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE posting_id uuid; posting public.ledger_transactions%ROWTYPE; action_id uuid;
BEGIN
 IF TG_TABLE_NAME='organization_actions' THEN IF NEW.type IN ('deposit','payment') THEN PERFORM public.aether_assert_organization_payment(NEW.id); END IF; RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN posting_id:=NEW.transaction_id; ELSE posting_id:=NEW.id; END IF;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=posting_id;
 IF posting.kind='construction' THEN PERFORM public.aether_assert_construction_money((SELECT id FROM public.construction_payments WHERE transaction_id=posting.id)); RETURN NULL; END IF;
 IF posting.kind='trade' AND EXISTS(SELECT 1 FROM public.market_orders WHERE transaction_id=posting.id AND (seller_organization_id IS NOT NULL OR buyer_organization_id IS NOT NULL)) THEN PERFORM public.aether_assert_enterprise_trade(posting.id); RETURN NULL; END IF;
 IF posting.kind='civic' THEN PERFORM public.aether_assert_civic_money((SELECT id FROM public.civic_cash_movements WHERE transaction_id=posting.id)); RETURN NULL; END IF;
 IF posting.kind='organization' OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=posting.id AND a.kind='organization') THEN
  SELECT id INTO STRICT action_id FROM public.organization_actions WHERE transaction_id=posting.id; PERFORM public.aether_assert_organization_payment(action_id);
 END IF; RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION aether_guard_company_closure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status='closed' AND (EXISTS(SELECT 1 FROM public.inventories WHERE organization_id=NEW.id AND (quantity<>0 OR reserved<>0 OR incoming<>0)) OR EXISTS(SELECT 1 FROM public.construction_projects WHERE organization_id=NEW.id AND status='running') OR EXISTS(SELECT 1 FROM public.production_jobs WHERE organization_id=NEW.id AND status='running') OR EXISTS(SELECT 1 FROM public.market_orders WHERE seller_organization_id=NEW.id AND status='open')) THEN RAISE EXCEPTION 'Company has goods or unfinished work' USING ERRCODE='23514'; END IF;RETURN NEW;END; $$;
--> statement-breakpoint
CREATE FUNCTION aether_assert_construction_stock(op_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE op public.inventory_operations%ROWTYPE; p public.construction_projects%ROWTYPE; held boolean; consumed boolean;
BEGIN
 SELECT * INTO STRICT op FROM public.inventory_operations WHERE id=op_id;SELECT * INTO STRICT p FROM public.construction_projects WHERE id=op.construction_project_id;held:=op.kind='construction-hold';consumed:=op.kind='construction-complete';
 IF op.actor_id IS DISTINCT FROM p.worker_id OR (held AND (p.started_in_xid<>op.created_in_xid OR p.status<>'running')) OR (NOT held AND (p.finished_in_xid<>op.created_in_xid OR (consumed AND p.status<>'completed') OR (NOT consumed AND p.status NOT IN ('cancelled','failed')))) OR (SELECT count(*) FROM public.construction_materials WHERE project_id=p.id)<>2 OR (SELECT count(*) FROM public.inventory_movements WHERE operation_id=op.id)<>2 THEN RAISE EXCEPTION 'Invalid construction stock lifecycle' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.construction_materials cm JOIN public.stock_reservations r ON r.id=cm.reservation_id JOIN public.inventories i ON i.id=r.inventory_id JOIN public.organizations o ON o.id=p.organization_id WHERE cm.project_id=p.id AND (i.organization_id IS DISTINCT FROM p.organization_id OR i.settlement_id<>o.settlement_id OR r.quantity<>CASE i.item_id WHEN '10000000-0000-4000-8000-000000000002'::uuid THEN 10 WHEN '10000000-0000-4000-8000-000000000003'::uuid THEN 8 ELSE -1 END OR r.status<>CASE WHEN held THEN 'held' WHEN consumed THEN 'consumed' ELSE 'released' END OR NOT EXISTS(SELECT 1 FROM public.inventory_movements m WHERE m.operation_id=op.id AND m.inventory_id=i.id AND m.incoming_delta=0 AND m.delta=CASE WHEN consumed THEN -r.quantity ELSE 0 END AND m.reserved_delta=CASE WHEN held THEN r.quantity ELSE -r.quantity END))) THEN RAISE EXCEPTION 'Construction requires exact reserved company materials' USING ERRCODE='23514'; END IF;
 IF (SELECT count(DISTINCT i.item_id) FROM public.construction_materials cm JOIN public.stock_reservations r ON r.id=cm.reservation_id JOIN public.inventories i ON i.id=r.inventory_id WHERE cm.project_id=p.id)<>2 THEN RAISE EXCEPTION 'Construction requires wood and stone' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_assert_construction_money(receipt_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.construction_payments%ROWTYPE; p public.construction_projects%ROWTYPE; t public.ledger_transactions%ROWTYPE; escrow uuid; other_account uuid; direction integer;
BEGIN
 SELECT * INTO STRICT r FROM public.construction_payments WHERE id=receipt_id;SELECT * INTO STRICT p FROM public.construction_projects WHERE id=r.project_id;SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=r.transaction_id;SELECT id INTO STRICT escrow FROM public.ledger_accounts WHERE project_id=p.id;
 IF r.stage='pay' THEN SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE organization_id=p.organization_id;ELSE SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE council_id=p.council_id;END IF;direction:=CASE WHEN r.stage='fund' THEN 1 ELSE -1 END;
 IF r.amount<>p.cost OR r.actor_id IS DISTINCT FROM p.worker_id OR t.actor_id IS DISTINCT FROM r.actor_id OR t.kind<>'construction' OR t.reference<>'construction:'||r.id::text OR t.created_in_xid<>r.created_in_xid OR t.metadata->>'projectId' IS DISTINCT FROM p.id::text OR (r.stage='fund' AND (p.status<>'running' OR p.started_in_xid<>r.created_in_xid)) OR (r.stage<>'fund' AND (p.finished_in_xid<>r.created_in_xid OR (r.stage='pay' AND p.status<>'completed') OR (r.stage='refund' AND p.status NOT IN ('cancelled','failed')))) OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=escrow AND delta=direction*r.amount) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=other_account AND delta=-direction*r.amount) THEN RAISE EXCEPTION 'Construction money requires exact escrow receipt' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_assert_construction(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.construction_projects%ROWTYPE; proposal public.civic_proposals%ROWTYPE; c public.local_councils%ROWTYPE; cash public.ledger_accounts%ROWTYPE; speed integer;
BEGIN
 SELECT * INTO STRICT p FROM public.construction_projects WHERE id=p_id;SELECT * INTO STRICT proposal FROM public.civic_proposals WHERE id=p.proposal_id;SELECT * INTO STRICT c FROM public.local_councils WHERE id=p.council_id;SELECT * INTO STRICT cash FROM public.ledger_accounts WHERE project_id=p.id;SELECT w.speed INTO STRICT speed FROM public.worlds w WHERE w.id=c.world_id;
 IF proposal.status<>'enacted' OR proposal.kind<>'workshop-building' OR proposal.council_id<>c.id OR proposal.target_capacity<>p.target_capacity OR p.created_in_xid<>proposal.finished_in_xid OR cash.kind<>'construction' OR cash.world_id<>c.world_id OR cash.balance<>(CASE WHEN p.status='running' THEN p.cost ELSE 0 END) THEN RAISE EXCEPTION 'Invalid authorized construction or escrow' USING ERRCODE='23514'; END IF;
 IF p.status<>'awaiting' THEN
  IF p.due_at<>p.started_at+make_interval(secs=>720.0/speed) OR NOT EXISTS(SELECT 1 FROM public.construction_payments WHERE project_id=p.id AND stage='fund' AND created_in_xid=p.started_in_xid) OR NOT EXISTS(SELECT 1 FROM public.inventory_operations WHERE construction_project_id=p.id AND kind='construction-hold' AND created_in_xid=p.started_in_xid) THEN RAISE EXCEPTION 'Construction requires funding and material hold' USING ERRCODE='23514'; END IF;
  IF p.status<>'running' AND (NOT EXISTS(SELECT 1 FROM public.construction_payments WHERE project_id=p.id AND stage=CASE WHEN p.status='completed' THEN 'pay' ELSE 'refund' END AND created_in_xid=p.finished_in_xid) OR NOT EXISTS(SELECT 1 FROM public.inventory_operations WHERE construction_project_id=p.id AND kind=CASE WHEN p.status='completed' THEN 'construction-complete' ELSE 'construction-cancel' END AND created_in_xid=p.finished_in_xid)) THEN RAISE EXCEPTION 'Construction finalization incomplete' USING ERRCODE='23514'; END IF;
 END IF;
 IF p.status='completed' AND p.finished_in_xid=txid_current() AND (p.finished_at<p.due_at OR NOT EXISTS(SELECT 1 FROM public.production_sites WHERE settlement_id=c.settlement_id AND workshop_built AND capacity=p.target_capacity)) THEN RAISE EXCEPTION 'Building completion requires elapsed work and capacity' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_construction_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF TG_TABLE_NAME='construction_projects' THEN PERFORM public.aether_assert_construction(NEW.id);ELSE PERFORM public.aether_assert_construction(NEW.project_id);END IF;RETURN NULL;END; $$;
CREATE CONSTRAINT TRIGGER construction_project_complete AFTER INSERT OR UPDATE ON construction_projects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_changed();
CREATE CONSTRAINT TRIGGER construction_material_complete AFTER INSERT ON construction_materials DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_changed();
CREATE CONSTRAINT TRIGGER construction_payment_project_complete AFTER INSERT ON construction_payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_changed();
CREATE FUNCTION aether_construction_money_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN IF TG_TABLE_NAME='construction_payments' THEN PERFORM public.aether_assert_construction_money(NEW.id);RETURN NULL;END IF;IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id;ELSE t_id:=NEW.id;END IF;IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='construction') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='construction') THEN SELECT id INTO STRICT r_id FROM public.construction_payments WHERE transaction_id=t_id;PERFORM public.aether_assert_construction_money(r_id);END IF;RETURN NULL;END; $$;
CREATE CONSTRAINT TRIGGER construction_payment_complete AFTER INSERT ON construction_payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_money_changed();
CREATE CONSTRAINT TRIGGER construction_posting_complete AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_money_changed();
CREATE CONSTRAINT TRIGGER construction_entry_complete AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_construction_money_changed();
CREATE FUNCTION aether_guard_construction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.local_councils%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' THEN IF NEW.status<>'awaiting' THEN RAISE EXCEPTION 'Construction starts awaiting a contract' USING ERRCODE='23514';END IF;
 ELSE
  IF OLD.status NOT IN ('awaiting','running') OR (OLD.status='running' AND (to_jsonb(NEW)-ARRAY['status','attempts','next_attempt_at','finished_at','finished_in_xid','result']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','attempts','next_attempt_at','finished_at','finished_in_xid','result'])) OR (OLD.status='awaiting' AND (NEW.status<>'running' OR (to_jsonb(NEW)-ARRAY['organization_id','worker_id','status','started_at','due_at','next_attempt_at','started_in_xid']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['organization_id','worker_id','status','started_at','due_at','next_attempt_at','started_in_xid']))) THEN RAISE EXCEPTION 'Construction definition/history immutable' USING ERRCODE='55000'; END IF;
  IF OLD.status='awaiting' THEN
   SELECT * INTO STRICT c FROM public.local_councils WHERE id=NEW.council_id;
   IF NOT public.aether_company_permission(NEW.organization_id,NEW.worker_id,true) OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=NEW.organization_id AND settlement_id=c.settlement_id) OR EXISTS(SELECT 1 FROM public.production_jobs WHERE character_id=NEW.worker_id AND status='running') OR NOT EXISTS(SELECT 1 FROM public.production_sites WHERE settlement_id=c.settlement_id AND NOT workshop_built AND capacity=NEW.base_capacity) OR NEW.started_in_xid<>txid_current() THEN RAISE EXCEPTION 'Local company, worker and unchanged site required' USING ERRCODE='23514';END IF;
  END IF;
 END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() OR NEW.status='failed' AND NEW.attempts<>5 THEN RAISE EXCEPTION 'Invalid construction finalization' USING ERRCODE='23514';END IF;RETURN NEW;
END; $$;
CREATE TRIGGER construction_guard BEFORE INSERT OR UPDATE ON construction_projects FOR EACH ROW EXECUTE FUNCTION aether_guard_construction();
REVOKE ALL ON FUNCTION aether_guard_construction() FROM PUBLIC;
CREATE OR REPLACE FUNCTION aether_guard_public_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.capacity=OLD.capacity AND NEW.workshop_built=OLD.workshop_built THEN RETURN NEW;END IF;
 IF EXISTS(SELECT 1 FROM public.construction_projects p JOIN public.local_councils c ON c.id=p.council_id WHERE c.settlement_id=OLD.settlement_id AND p.status='completed' AND p.finished_in_xid=txid_current() AND p.base_capacity=OLD.capacity AND p.target_capacity=NEW.capacity AND NEW.workshop_built AND NOT OLD.workshop_built) THEN RETURN NEW;END IF;
 IF NEW.workshop_built IS DISTINCT FROM OLD.workshop_built OR NEW.capacity<>OLD.capacity+1 OR NEW.capacity>4 OR EXISTS(SELECT 1 FROM public.construction_projects p JOIN public.local_councils c ON c.id=p.council_id WHERE c.settlement_id=OLD.settlement_id AND p.status IN ('awaiting','running')) OR NOT EXISTS(SELECT 1 FROM public.civic_proposals p JOIN public.local_councils c ON c.id=p.council_id WHERE c.settlement_id=OLD.settlement_id AND p.kind='workshop-expansion' AND p.status='enacted' AND p.target_capacity=NEW.capacity AND p.finished_in_xid=txid_current()) THEN RAISE EXCEPTION 'Capacity change requires authorized completed work' USING ERRCODE='23514';END IF;RETURN NEW;
END; $$;
DROP TRIGGER public_capacity_guard ON production_sites;
CREATE TRIGGER public_capacity_guard BEFORE UPDATE OF capacity,workshop_built ON production_sites FOR EACH ROW EXECUTE FUNCTION aether_guard_public_capacity();
CREATE FUNCTION aether_guard_construction_worker() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid;
BEGIN IF TG_TABLE_NAME='characters' THEN actor:=NEW.id;ELSE actor:=NEW.character_id;END IF;PERFORM 1 FROM public.characters WHERE id=actor FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.construction_projects WHERE worker_id=actor AND status='running') THEN RAISE EXCEPTION 'Resolve construction work before travel, production or retirement' USING ERRCODE='23514';END IF;RETURN NEW;END; $$;
CREATE TRIGGER construction_production_worker BEFORE INSERT ON production_jobs FOR EACH ROW EXECUTE FUNCTION aether_guard_construction_worker();
CREATE TRIGGER construction_travel_worker BEFORE INSERT ON journeys FOR EACH ROW EXECUTE FUNCTION aether_guard_construction_worker();
CREATE TRIGGER construction_retirement_worker BEFORE UPDATE OF status ON characters FOR EACH ROW WHEN(NEW.status<>'active') EXECUTE FUNCTION aether_guard_construction_worker();
REVOKE ALL ON FUNCTION aether_guard_construction_worker() FROM PUBLIC;
CREATE TRIGGER construction_projects_no_delete BEFORE DELETE OR TRUNCATE ON construction_projects FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER construction_materials_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON construction_materials FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER construction_payments_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON construction_payments FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
