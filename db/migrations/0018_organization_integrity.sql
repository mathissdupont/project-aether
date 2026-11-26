CREATE FUNCTION aether_assert_organization(org_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE o public.organizations%ROWTYPE; a public.ledger_accounts%ROWTYPE;
BEGIN
 SELECT * INTO STRICT o FROM public.organizations WHERE id=org_id;
 SELECT * INTO STRICT a FROM public.ledger_accounts WHERE organization_id=o.id;
 IF a.kind<>'organization' OR a.world_id<>o.world_id OR NOT EXISTS(SELECT 1 FROM public.settlements s JOIN public.provinces p ON p.id=s.province_id WHERE s.id=o.settlement_id AND p.world_id=o.world_id) THEN RAISE EXCEPTION 'Invalid organization treasury/location' USING ERRCODE='23514'; END IF;
 IF o.status='active' THEN
  IF (SELECT count(*) FROM public.organization_memberships WHERE organization_id=o.id AND status='active' AND role='owner')<>1 OR NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=o.id AND character_id=o.owner_id AND status='active' AND role='owner') THEN RAISE EXCEPTION 'Organization requires one owner' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.organization_memberships m JOIN public.characters c ON c.id=m.character_id WHERE m.organization_id=o.id AND m.status='active' AND (c.status<>'active' OR c.is_npc OR c.world_id<>o.world_id)) THEN RAISE EXCEPTION 'Invalid active organization member' USING ERRCODE='23514'; END IF;
 ELSIF a.balance<>0 OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=o.id AND status='active') OR EXISTS(SELECT 1 FROM public.organization_invitations WHERE organization_id=o.id AND status='pending') THEN RAISE EXCEPTION 'Closed organization retains assets/members/invitations' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_organization_changed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE org_id uuid;
BEGIN
 IF TG_TABLE_NAME='organizations' THEN org_id:=NEW.id; ELSE org_id:=NEW.organization_id; END IF;
 IF org_id IS NOT NULL THEN PERFORM public.aether_assert_organization(org_id); END IF; RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER organization_complete AFTER INSERT OR UPDATE ON organizations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_organization_changed();
CREATE CONSTRAINT TRIGGER organization_members_complete AFTER INSERT OR UPDATE ON organization_memberships DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_organization_changed();
CREATE CONSTRAINT TRIGGER organization_account_complete AFTER INSERT ON ledger_accounts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_organization_changed();
CREATE CONSTRAINT TRIGGER organization_invitation_complete AFTER INSERT OR UPDATE ON organization_invitations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_organization_changed();
--> statement-breakpoint
CREATE FUNCTION aether_guard_organization() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.status='closed' OR (to_jsonb(NEW)-ARRAY['owner_id','status']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['owner_id','status']) THEN RAISE EXCEPTION 'Organization definition/history is immutable' USING ERRCODE='55000'; END IF;
 IF NEW.owner_id<>OLD.owner_id AND NOT EXISTS(SELECT 1 FROM public.organization_actions WHERE organization_id=OLD.id AND type='transferred' AND actor_id=OLD.owner_id AND subject_id=NEW.owner_id AND created_in_xid=txid_current()) THEN RAISE EXCEPTION 'Ownership transfer requires an audit' USING ERRCODE='23514'; END IF;
 IF NEW.status<>OLD.status AND NOT EXISTS(SELECT 1 FROM public.organization_actions WHERE organization_id=OLD.id AND type='closed' AND actor_id=OLD.owner_id AND created_in_xid=txid_current()) THEN RAISE EXCEPTION 'Closure requires an audit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER organization_guard BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION aether_guard_organization();
CREATE FUNCTION aether_guard_organization_member() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='UPDATE' AND (OLD.status<>'active' OR (to_jsonb(NEW)-ARRAY['role','status','ended_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['role','status','ended_at'])) THEN RAISE EXCEPTION 'Membership history is immutable' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.organization_actions WHERE organization_id=NEW.organization_id AND subject_id=NEW.character_id AND created_in_xid=txid_current()) THEN RAISE EXCEPTION 'Membership change requires an audit' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER organization_member_guard BEFORE INSERT OR UPDATE ON organization_memberships FOR EACH ROW EXECUTE FUNCTION aether_guard_organization_member();
CREATE FUNCTION aether_guard_organization_invitation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status<>'pending' OR (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') THEN RAISE EXCEPTION 'Invitation history is immutable' USING ERRCODE='55000'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER organization_invitation_guard BEFORE UPDATE ON organization_invitations FOR EACH ROW EXECUTE FUNCTION aether_guard_organization_invitation();
CREATE FUNCTION aether_guard_member_retirement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status<>'active' AND EXISTS(SELECT 1 FROM public.organization_memberships WHERE character_id=NEW.id AND status='active') THEN RAISE EXCEPTION 'Resolve organization memberships before retirement' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER organization_retirement_guard BEFORE UPDATE OF status ON characters FOR EACH ROW EXECUTE FUNCTION aether_guard_member_retirement();
--> statement-breakpoint
CREATE FUNCTION aether_guard_organization_money() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE role_name text;
BEGIN
 IF NEW.type NOT IN ('deposit','payment') THEN RETURN NEW; END IF;
 SELECT m.role INTO STRICT role_name FROM public.organization_memberships m JOIN public.organizations o ON o.id=m.organization_id JOIN public.characters c ON c.id=m.character_id
  WHERE m.organization_id=NEW.organization_id AND m.character_id=NEW.actor_id AND m.status='active' AND o.status='active' AND c.status='active';
 IF (NEW.type='deposit' AND NEW.subject_id<>NEW.actor_id) OR (NEW.type='payment' AND role_name NOT IN ('owner','steward')) OR NOT EXISTS(SELECT 1 FROM public.organization_memberships WHERE organization_id=NEW.organization_id AND character_id=NEW.subject_id AND status='active') THEN RAISE EXCEPTION 'Organization money permission denied' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER organization_money_guard BEFORE INSERT ON organization_actions FOR EACH ROW EXECUTE FUNCTION aether_guard_organization_money();
CREATE FUNCTION aether_assert_organization_payment(action_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE action public.organization_actions%ROWTYPE; posting public.ledger_transactions%ROWTYPE; treasury uuid; personal uuid; direction integer;
BEGIN
 SELECT * INTO STRICT action FROM public.organization_actions WHERE id=action_id;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=action.transaction_id;
 SELECT id INTO STRICT treasury FROM public.ledger_accounts WHERE organization_id=action.organization_id;
 SELECT id INTO STRICT personal FROM public.ledger_accounts WHERE character_id=action.subject_id;
 direction:=CASE WHEN action.type='deposit' THEN 1 ELSE -1 END;
 IF action.type NOT IN ('deposit','payment') OR posting.kind<>'organization' OR posting.actor_id<>action.actor_id OR posting.created_in_xid<>action.created_in_xid OR posting.reference<>'organization:'||action.id::text OR posting.metadata->>'organizationId' IS DISTINCT FROM action.organization_id::text OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=posting.id)<>2 OR
 NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=posting.id AND account_id=treasury AND delta=direction*action.amount) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=posting.id AND account_id=personal AND delta=-direction*action.amount) THEN RAISE EXCEPTION 'Invalid organization payment journal' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_validate_organization_money() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE posting_id uuid; posting public.ledger_transactions%ROWTYPE; action_id uuid;
BEGIN
 IF TG_TABLE_NAME='organization_actions' THEN IF NEW.type IN ('deposit','payment') THEN PERFORM public.aether_assert_organization_payment(NEW.id); END IF; RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN posting_id:=NEW.transaction_id; ELSE posting_id:=NEW.id; END IF;
 SELECT * INTO STRICT posting FROM public.ledger_transactions WHERE id=posting_id;
 IF posting.kind='organization' OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=posting.id AND a.kind='organization') THEN
  SELECT id INTO STRICT action_id FROM public.organization_actions WHERE transaction_id=posting.id; PERFORM public.aether_assert_organization_payment(action_id);
 END IF; RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER organization_money_complete AFTER INSERT ON organization_actions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_organization_money();
CREATE CONSTRAINT TRIGGER organization_posting_complete AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_organization_money();
CREATE CONSTRAINT TRIGGER organization_entry_complete AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_organization_money();
CREATE TRIGGER organization_actions_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON organization_actions FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER organizations_no_delete BEFORE DELETE OR TRUNCATE ON organizations FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER organization_members_no_delete BEFORE DELETE OR TRUNCATE ON organization_memberships FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER organization_invites_no_delete BEFORE DELETE OR TRUNCATE ON organization_invitations FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
