CREATE FUNCTION aether_guard_citizenship_application() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.characters%ROWTYPE; speed integer;
BEGIN
 SELECT * INTO STRICT a FROM public.characters WHERE id=NEW.character_id FOR UPDATE;
 SELECT w.speed INTO STRICT speed FROM public.states s JOIN public.worlds w ON w.id=s.world_id WHERE s.id=NEW.state_id AND s.world_id=a.world_id;
 IF NEW.due_at<>NEW.started_at+make_interval(secs=>720.0/speed) THEN RAISE EXCEPTION 'Invalid citizenship duration' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'pending' OR a.status<>'active' OR a.settlement_id<>NEW.settlement_id OR EXISTS(SELECT 1 FROM public.citizenships WHERE character_id=a.id) OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=a.id AND status='travelling') OR NOT EXISTS(SELECT 1 FROM public.settlements s JOIN public.state_territories t ON t.province_id=s.province_id WHERE s.id=NEW.settlement_id AND t.state_id=NEW.state_id AND t.relation='sovereignty' AND t.valid_until IS NULL) THEN RAISE EXCEPTION 'Local noncitizen required for admission' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD.status<>'pending' OR (to_jsonb(NEW)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','result']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','result']) THEN RAISE EXCEPTION 'Application history is immutable' USING ERRCODE='55000'; END IF;
  IF NEW.status='accepted' AND (NEW.finished_at<NEW.due_at OR a.status<>'active' OR a.settlement_id<>NEW.settlement_id OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=a.id AND (status='travelling' OR started_at>=NEW.started_at)) OR EXISTS(SELECT 1 FROM public.citizenships WHERE character_id=a.id) OR NOT EXISTS(SELECT 1 FROM public.settlements s JOIN public.state_territories t ON t.province_id=s.province_id WHERE s.id=a.settlement_id AND t.state_id=NEW.state_id AND t.relation='sovereignty' AND t.valid_until IS NULL)) THEN RAISE EXCEPTION 'Admission conditions not satisfied' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() OR NEW.status='failed' AND NEW.attempts<>5 THEN RAISE EXCEPTION 'Invalid admission finalization' USING ERRCODE='23514'; END IF;RETURN NEW;
END; $$;
CREATE TRIGGER citizenship_application_guard BEFORE INSERT OR UPDATE ON citizenship_applications FOR EACH ROW EXECUTE FUNCTION aether_guard_citizenship_application();
REVOKE ALL ON FUNCTION aether_guard_citizenship_application() FROM PUBLIC;
CREATE FUNCTION aether_guard_citizenship_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Repeated insert-only seed may encounter already retired original NPCs.
 IF EXISTS(SELECT 1 FROM public.citizenships WHERE character_id=NEW.character_id AND state_id=NEW.state_id) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.characters a JOIN public.settlements s ON s.id=a.home_settlement_id JOIN public.state_territories t ON t.province_id=s.province_id JOIN public.states n ON n.id=t.state_id WHERE a.id=NEW.character_id AND a.status='active' AND a.start_path='citizen' AND n.kind='established' AND t.state_id=NEW.state_id AND t.relation='sovereignty' AND t.valid_until IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.citizenship_applications WHERE character_id=NEW.character_id AND state_id=NEW.state_id AND status='accepted' AND finished_in_xid=txid_current() AND finished_at=NEW.granted_at) THEN RAISE EXCEPTION 'Citizenship requires a valid start or completed admission' USING ERRCODE='23514'; END IF;RETURN NEW;
END; $$;
CREATE TRIGGER citizenship_grant_guard BEFORE INSERT ON citizenships FOR EACH ROW EXECUTE FUNCTION aether_guard_citizenship_grant();
CREATE FUNCTION aether_assert_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='accepted' AND NOT EXISTS(SELECT 1 FROM public.citizenships WHERE character_id=NEW.character_id AND state_id=NEW.state_id AND granted_at=NEW.finished_at) THEN RAISE EXCEPTION 'Accepted admission requires citizenship in same commit' USING ERRCODE='23514'; END IF;RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER citizenship_application_complete AFTER INSERT OR UPDATE ON citizenship_applications DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_assert_admission();
--> statement-breakpoint
CREATE FUNCTION aether_guard_campaign_meeting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.state_elections%ROWTYPE; a public.characters%ROWTYPE; nation uuid; speed integer;
BEGIN
 SELECT * INTO STRICT a FROM public.characters WHERE id=NEW.candidate_id FOR UPDATE;
 SELECT * INTO STRICT e FROM public.state_elections WHERE id=NEW.election_id FOR UPDATE;
 SELECT o.state_id,w.speed INTO STRICT nation,speed FROM public.state_offices o JOIN public.states s ON s.id=o.state_id JOIN public.worlds w ON w.id=s.world_id WHERE o.id=e.office_id;
 IF NEW.due_at<>NEW.started_at+make_interval(secs=>120.0/speed) OR NEW.started_at<e.started_at OR NEW.due_at>e.nomination_ends_at THEN RAISE EXCEPTION 'Invalid meeting duration or campaign phase' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.status<>'running' OR (to_jsonb(NEW)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','result']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','result'])) THEN RAISE EXCEPTION 'Meeting history is immutable' USING ERRCODE='55000'; END IF;
 IF TG_OP='INSERT' AND NEW.status<>'running' OR NEW.status='completed' AND NEW.finished_at<NEW.due_at THEN RAISE EXCEPTION 'Invalid meeting finalization' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' OR NEW.status='completed' THEN
  IF e.status<>'nominating' OR a.status<>'active' OR a.settlement_id<>NEW.settlement_id OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=a.id AND (status='travelling' OR (NEW.status='completed' AND started_at>=NEW.started_at))) OR NOT EXISTS(SELECT 1 FROM public.state_candidates WHERE election_id=e.id AND character_id=a.id AND withdrawn_at IS NULL) OR NOT EXISTS(SELECT 1 FROM public.citizenships WHERE character_id=a.id AND state_id=nation) OR NOT EXISTS(SELECT 1 FROM public.settlements s JOIN public.state_territories t ON t.province_id=s.province_id WHERE s.id=NEW.settlement_id AND t.state_id=nation AND t.relation='sovereignty' AND t.valid_until IS NULL) THEN RAISE EXCEPTION 'Active local candidate required for meeting' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() OR NEW.status='failed' AND NEW.attempts<>5 THEN RAISE EXCEPTION 'Invalid meeting finalization' USING ERRCODE='23514'; END IF;RETURN NEW;
END; $$;
CREATE TRIGGER campaign_meeting_guard BEFORE INSERT OR UPDATE ON campaign_meetings FOR EACH ROW EXECUTE FUNCTION aether_guard_campaign_meeting();
REVOKE ALL ON FUNCTION aether_guard_campaign_meeting() FROM PUBLIC;
CREATE FUNCTION aether_guard_campaign_endorsement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.state_elections%ROWTYPE; expected uuid[];
BEGIN
 PERFORM 1 FROM public.characters WHERE id=NEW.actor_id AND status='active' FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Active endorser required' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT e FROM public.state_elections WHERE id=NEW.election_id FOR UPDATE;
 IF e.status<>'nominating' OR NEW.created_at<e.started_at OR NEW.created_at>=e.nomination_ends_at OR NOT EXISTS(SELECT 1 FROM public.state_candidates c JOIN public.characters a ON a.id=c.character_id WHERE c.election_id=e.id AND c.character_id=NEW.candidate_id AND c.withdrawn_at IS NULL AND a.status='active') THEN RAISE EXCEPTION 'Active campaign candidate required' USING ERRCODE='23514'; END IF;
 IF NEW.organization_id IS NULL THEN expected:=ARRAY[NEW.actor_id];
 ELSE
  PERFORM 1 FROM public.organizations WHERE id=NEW.organization_id AND status='active' AND owner_id=NEW.actor_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Active organization owner required' USING ERRCODE='23514'; END IF;
  SELECT array_agg(a.id ORDER BY a.id) INTO expected FROM public.organization_memberships m JOIN public.characters a ON a.id=m.character_id JOIN public.state_electors v ON v.character_id=a.id AND v.election_id=e.id WHERE m.organization_id=NEW.organization_id AND m.status='active' AND a.status='active';
 END IF;
 IF NEW.supporter_ids IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Endorsement requires exact eligible member snapshot' USING ERRCODE='23514'; END IF;RETURN NEW;
END; $$;
CREATE TRIGGER campaign_endorsement_guard BEFORE INSERT ON campaign_endorsements FOR EACH ROW EXECUTE FUNCTION aether_guard_campaign_endorsement();
REVOKE ALL ON FUNCTION aether_guard_campaign_endorsement() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER citizenships_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON citizenships FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER citizenship_applications_no_delete BEFORE DELETE OR TRUNCATE ON citizenship_applications FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER campaign_meetings_no_delete BEFORE DELETE OR TRUNCATE ON campaign_meetings FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER campaign_endorsements_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON campaign_endorsements FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
