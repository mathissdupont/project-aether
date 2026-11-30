CREATE OR REPLACE FUNCTION aether_guard_construction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.local_councils%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' THEN IF NEW.status<>'awaiting' THEN RAISE EXCEPTION 'Construction starts awaiting a contract' USING ERRCODE='23514';END IF;
 ELSE
  IF OLD.status NOT IN ('awaiting','running') OR (OLD.status='running' AND (to_jsonb(NEW)-ARRAY['status','attempts','next_attempt_at','finished_at','finished_in_xid','result']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','attempts','next_attempt_at','finished_at','finished_in_xid','result'])) OR (OLD.status='awaiting' AND (NEW.status<>'running' OR (to_jsonb(NEW)-ARRAY['organization_id','worker_id','status','started_at','due_at','next_attempt_at','started_in_xid']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['organization_id','worker_id','status','started_at','due_at','next_attempt_at','started_in_xid']))) THEN RAISE EXCEPTION 'Construction definition/history immutable' USING ERRCODE='55000'; END IF;
  IF OLD.status='awaiting' THEN
   PERFORM 1 FROM public.characters WHERE id=NEW.worker_id FOR UPDATE;
   SELECT * INTO STRICT c FROM public.local_councils WHERE id=NEW.council_id;
   IF NOT public.aether_company_permission(NEW.organization_id,NEW.worker_id,true) OR NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=NEW.organization_id AND settlement_id=c.settlement_id) OR EXISTS(SELECT 1 FROM public.production_jobs WHERE character_id=NEW.worker_id AND status='running') OR NOT EXISTS(SELECT 1 FROM public.production_sites WHERE settlement_id=c.settlement_id AND NOT workshop_built AND capacity=NEW.base_capacity) OR NEW.started_in_xid<>txid_current() THEN RAISE EXCEPTION 'Local company, worker and unchanged site required' USING ERRCODE='23514';END IF;
  END IF;
 END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() OR NEW.status='failed' AND NEW.attempts<>5 THEN RAISE EXCEPTION 'Invalid construction finalization' USING ERRCODE='23514';END IF;RETURN NEW;
END; $$;
