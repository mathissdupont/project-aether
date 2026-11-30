CREATE FUNCTION aether_assert_state_election(e_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e public.state_elections%ROWTYPE; e_state_id uuid; speed integer; turnout integer; leaders integer; winner uuid;
BEGIN
 SELECT * INTO STRICT e FROM public.state_elections WHERE id=e_id; SELECT s.id,w.speed INTO STRICT e_state_id,speed FROM public.state_offices o JOIN public.states s ON s.id=o.state_id JOIN public.worlds w ON w.id=s.world_id WHERE o.id=e.office_id;
 IF e.eligible_count<>(SELECT count(*) FROM public.state_electors WHERE election_id=e.id) OR e.nomination_ends_at<>e.started_at+make_interval(secs=>720.0/speed) OR e.voting_ends_at<>e.nomination_ends_at+make_interval(secs=>720.0/speed) OR (e.status='failed' AND e.attempts<>5) THEN RAISE EXCEPTION 'Invalid state election definition' USING ERRCODE='23514'; END IF;
 IF e.status='resolved' AND e.finished_in_xid=txid_current() THEN
  SELECT count(*) INTO turnout FROM public.state_votes WHERE election_id=e.id;
  WITH counts AS (SELECT c.character_id,count(v.character_id) votes FROM public.state_candidates c JOIN public.characters a ON a.id=c.character_id JOIN public.citizenships z ON z.character_id=a.id AND z.state_id=e_state_id LEFT JOIN public.state_votes v ON v.election_id=c.election_id AND v.candidate_id=c.character_id WHERE c.election_id=e.id AND c.withdrawn_at IS NULL AND a.status='active' GROUP BY c.character_id), best AS (SELECT * FROM counts WHERE votes=(SELECT max(votes) FROM counts)) SELECT count(*),(array_agg(character_id))[1] INTO leaders,winner FROM best;
  IF turnout<ceil(e.eligible_count/2.0) OR leaders<>1 OR winner IS DISTINCT FROM e.winner_id OR NOT EXISTS(SELECT 1 FROM public.office_holders WHERE election_id=e.id AND office_id=e.office_id AND character_id=e.winner_id AND created_in_xid=e.finished_in_xid) THEN RAISE EXCEPTION 'Winner requires a valid majority election and mandate' USING ERRCODE='23514'; END IF;
 END IF;
END; $$;
CREATE FUNCTION aether_state_election_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF TG_TABLE_NAME='state_elections' THEN PERFORM public.aether_assert_state_election(NEW.id); ELSE PERFORM public.aether_assert_state_election(NEW.election_id); END IF; RETURN NULL; END; $$;
CREATE CONSTRAINT TRIGGER state_election_complete AFTER INSERT OR UPDATE ON state_elections DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_state_election_changed();
CREATE CONSTRAINT TRIGGER state_elector_complete AFTER INSERT ON state_electors DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_state_election_changed();
CREATE CONSTRAINT TRIGGER state_vote_complete AFTER INSERT ON state_votes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_state_election_changed();
CREATE CONSTRAINT TRIGGER state_mandate_complete AFTER INSERT ON office_holders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_state_election_changed();
--> statement-breakpoint
CREATE FUNCTION aether_guard_state_election() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'nominating' OR NOT EXISTS(SELECT 1 FROM public.characters a JOIN public.citizenships c ON c.character_id=a.id JOIN public.state_offices o ON o.state_id=c.state_id WHERE o.id=NEW.office_id AND a.id=NEW.initiator_id AND a.status='active' AND NOT a.is_npc) OR EXISTS(SELECT 1 FROM public.office_holders WHERE office_id=NEW.office_id AND ended_at IS NULL AND term_ends_at>NEW.started_at) THEN RAISE EXCEPTION 'Citizen initiation requires an available office' USING ERRCODE='23514'; END IF;
 ELSIF OLD.status NOT IN ('nominating','voting') OR (to_jsonb(NEW)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','winner_id','result']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','next_attempt_at','attempts','finished_at','finished_in_xid','winner_id','result']) OR (OLD.status='voting' AND NEW.status='nominating') OR (OLD.status='nominating' AND NEW.status='resolved') THEN RAISE EXCEPTION 'Election definition/history is immutable' USING ERRCODE='55000'; END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() THEN RAISE EXCEPTION 'Invalid election finalization' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER state_election_guard BEFORE INSERT OR UPDATE ON state_elections FOR EACH ROW EXECUTE FUNCTION aether_guard_state_election();
REVOKE ALL ON FUNCTION aether_guard_state_election() FROM PUBLIC;
CREATE FUNCTION aether_guard_state_elector() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.state_elections e JOIN public.state_offices o ON o.id=e.office_id JOIN public.citizenships c ON c.state_id=o.state_id JOIN public.characters a ON a.id=c.character_id WHERE e.id=NEW.election_id AND a.id=NEW.character_id AND a.status='active' AND a.player_id IS NOT DISTINCT FROM NEW.player_id AND e.created_in_xid=txid_current()) THEN RAISE EXCEPTION 'Invalid citizenship electorate snapshot' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER state_elector_guard BEFORE INSERT ON state_electors FOR EACH ROW EXECUTE FUNCTION aether_guard_state_elector();
CREATE FUNCTION aether_guard_state_candidate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e public.state_elections%ROWTYPE;
BEGIN
 SELECT * INTO STRICT e FROM public.state_elections WHERE id=NEW.election_id;
 IF e.status<>'nominating' OR NEW.nominated_at<e.started_at OR NEW.nominated_at>=e.nomination_ends_at THEN RAISE EXCEPTION 'Nominations are closed' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM public.characters a JOIN public.citizenships c ON c.character_id=a.id JOIN public.state_offices o ON o.state_id=c.state_id WHERE a.id=NEW.character_id AND a.status='active' AND o.id=e.office_id) THEN RAISE EXCEPTION 'Active citizen candidacy required' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL OR NEW.withdrawn_at>=e.nomination_ends_at OR (to_jsonb(NEW)-'withdrawn_at') IS DISTINCT FROM (to_jsonb(OLD)-'withdrawn_at')) THEN RAISE EXCEPTION 'Candidate history is immutable' USING ERRCODE='55000'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER state_candidate_guard BEFORE INSERT OR UPDATE ON state_candidates FOR EACH ROW EXECUTE FUNCTION aether_guard_state_candidate();
CREATE FUNCTION aether_guard_state_vote() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.state_elections%ROWTYPE;
BEGIN
 PERFORM 1 FROM public.characters WHERE id=NEW.character_id AND status='active' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Inactive state voter' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT e FROM public.state_elections WHERE id=NEW.election_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.citizenships z JOIN public.state_offices o ON o.state_id=z.state_id WHERE z.character_id=NEW.character_id AND o.id=e.office_id) OR e.status<>'voting' OR NEW.cast_at<e.nomination_ends_at OR NEW.cast_at>=e.voting_ends_at OR NOT EXISTS(SELECT 1 FROM public.state_candidates c JOIN public.characters a ON a.id=c.character_id JOIN public.citizenships z ON z.character_id=a.id JOIN public.state_offices o ON o.state_id=z.state_id WHERE c.election_id=e.id AND c.character_id=NEW.candidate_id AND c.withdrawn_at IS NULL AND a.status='active' AND o.id=e.office_id) THEN RAISE EXCEPTION 'State voting or candidate is unavailable' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER state_vote_guard BEFORE INSERT ON state_votes FOR EACH ROW EXECUTE FUNCTION aether_guard_state_vote();
REVOKE ALL ON FUNCTION aether_guard_state_vote() FROM PUBLIC;
CREATE FUNCTION aether_guard_office_holder() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e public.state_elections%ROWTYPE; speed integer;
BEGIN
 IF TG_OP='UPDATE' THEN IF OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL OR (to_jsonb(NEW)-'ended_at') IS DISTINCT FROM (to_jsonb(OLD)-'ended_at') THEN RAISE EXCEPTION 'Mandate history is immutable' USING ERRCODE='55000'; END IF;
 ELSE
  SELECT * INTO STRICT e FROM public.state_elections WHERE id=NEW.election_id;SELECT w.speed INTO STRICT speed FROM public.state_offices o JOIN public.states s ON s.id=o.state_id JOIN public.worlds w ON w.id=s.world_id WHERE o.id=NEW.office_id;
  IF e.status<>'resolved' OR e.office_id<>NEW.office_id OR e.winner_id<>NEW.character_id OR e.finished_in_xid<>txid_current() OR NEW.started_at<>e.finished_at OR NEW.term_ends_at<>NEW.started_at+make_interval(secs=>345600.0/speed) OR NEW.ended_at IS NOT NULL THEN RAISE EXCEPTION 'Mandate requires an election result' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END; $$;
CREATE TRIGGER office_holder_guard BEFORE INSERT OR UPDATE ON office_holders FOR EACH ROW EXECUTE FUNCTION aether_guard_office_holder();
CREATE FUNCTION aether_guard_office_retirement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status<>'active' AND EXISTS(SELECT 1 FROM public.office_holders WHERE character_id=NEW.id AND ended_at IS NULL) THEN RAISE EXCEPTION 'Resolve state office before retirement' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER office_retirement_guard BEFORE UPDATE OF status ON characters FOR EACH ROW EXECUTE FUNCTION aether_guard_office_retirement();
--> statement-breakpoint
CREATE FUNCTION aether_guard_state_cash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM 1 FROM public.characters a JOIN public.citizenships c ON c.character_id=a.id WHERE a.id=NEW.actor_id AND a.status='active' AND c.state_id=NEW.state_id FOR UPDATE OF a;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=NEW.actor_id AND status='travelling') THEN RAISE EXCEPTION 'Active citizen required for state money' USING ERRCODE='23514'; END IF;
 IF NEW.kind='grant' AND (NOT EXISTS(SELECT 1 FROM public.office_holders h JOIN public.state_offices o ON o.id=h.office_id WHERE h.id=NEW.mandate_id AND o.state_id=NEW.state_id AND h.character_id=NEW.actor_id AND h.ended_at IS NULL AND h.started_at<=NEW.created_at AND h.term_ends_at>NEW.created_at) OR NOT EXISTS(SELECT 1 FROM public.local_councils c JOIN public.settlements s ON s.id=c.settlement_id JOIN public.state_territories t ON t.province_id=s.province_id WHERE c.id=NEW.council_id AND t.state_id=NEW.state_id AND t.relation='sovereignty' AND t.valid_until IS NULL)) THEN RAISE EXCEPTION 'Current mandate and domestic council required' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER state_cash_guard BEFORE INSERT ON state_cash_movements FOR EACH ROW EXECUTE FUNCTION aether_guard_state_cash();
REVOKE ALL ON FUNCTION aether_guard_state_cash() FROM PUBLIC;
CREATE FUNCTION aether_assert_state_money(receipt_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.state_cash_movements%ROWTYPE; t public.ledger_transactions%ROWTYPE; treasury uuid; other_account uuid; direction integer;
BEGIN
 SELECT * INTO STRICT r FROM public.state_cash_movements WHERE id=receipt_id; SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=r.transaction_id;SELECT id INTO STRICT treasury FROM public.ledger_accounts WHERE state_id=r.state_id;
 direction:=CASE WHEN r.kind='contribution' THEN 1 ELSE -1 END;
 IF r.kind='contribution' THEN SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE character_id=r.actor_id; ELSE SELECT id INTO STRICT other_account FROM public.ledger_accounts WHERE council_id=r.council_id; END IF;
 IF t.kind<>'state' OR t.actor_id IS DISTINCT FROM r.actor_id OR t.created_in_xid<>r.created_in_xid OR t.reference<>'state:'||r.id::text OR t.metadata->>'stateId' IS DISTINCT FROM r.state_id::text OR (SELECT count(*) FROM public.ledger_entries WHERE transaction_id=t.id)<>2 OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=treasury AND delta=direction*r.amount) OR NOT EXISTS(SELECT 1 FROM public.ledger_entries WHERE transaction_id=t.id AND account_id=other_account AND delta=-direction*r.amount) THEN RAISE EXCEPTION 'State money requires an exact balanced journal' USING ERRCODE='23514'; END IF;
END; $$;
CREATE FUNCTION aether_validate_state_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; receipt_id uuid;
BEGIN
 IF TG_TABLE_NAME='state_cash_movements' THEN PERFORM public.aether_assert_state_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='state') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='state') THEN SELECT id INTO STRICT receipt_id FROM public.state_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_state_money(receipt_id); END IF; RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER state_cash_complete AFTER INSERT ON state_cash_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_state_money();
CREATE CONSTRAINT TRIGGER state_posting_complete AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_state_money();
CREATE CONSTRAINT TRIGGER state_entry_complete AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_state_money();
CREATE OR REPLACE FUNCTION aether_validate_civic_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN
 IF TG_TABLE_NAME='civic_cash_movements' THEN PERFORM public.aether_assert_civic_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='state') THEN SELECT id INTO STRICT r_id FROM public.state_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_state_money(r_id); RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='civic') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='civic') THEN SELECT id INTO STRICT r_id FROM public.civic_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_civic_money(r_id); END IF; RETURN NULL;
END; $$;
--> statement-breakpoint
CREATE TRIGGER state_offices_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON state_offices FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER state_elections_no_delete BEFORE DELETE OR TRUNCATE ON state_elections FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER state_electors_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON state_electors FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER state_candidates_no_delete BEFORE DELETE OR TRUNCATE ON state_candidates FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER state_votes_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON state_votes FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER office_holders_no_delete BEFORE DELETE OR TRUNCATE ON office_holders FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER state_cash_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON state_cash_movements FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
