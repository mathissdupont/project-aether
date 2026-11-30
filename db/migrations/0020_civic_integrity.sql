CREATE FUNCTION aether_assert_civic_proposal(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
CREATE FUNCTION aether_civic_proposal_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF TG_TABLE_NAME='civic_proposals' THEN PERFORM public.aether_assert_civic_proposal(NEW.id); ELSE PERFORM public.aether_assert_civic_proposal(NEW.proposal_id); END IF; RETURN NULL; END; $$;
CREATE CONSTRAINT TRIGGER civic_proposal_complete AFTER INSERT OR UPDATE ON civic_proposals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_civic_proposal_changed();
CREATE CONSTRAINT TRIGGER civic_elector_complete AFTER INSERT ON civic_electors DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_civic_proposal_changed();
CREATE CONSTRAINT TRIGGER civic_vote_complete AFTER INSERT ON civic_votes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_civic_proposal_changed();
--> statement-breakpoint
CREATE FUNCTION aether_guard_civic_proposal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM public.characters a JOIN public.local_councils c ON c.settlement_id=a.home_settlement_id WHERE c.id=NEW.council_id AND a.id=NEW.proposer_id AND a.status='active' AND NOT a.is_npc AND a.world_id=c.world_id) THEN RAISE EXCEPTION 'Resident proposal required' USING ERRCODE='23514'; END IF;
 ELSIF OLD.status<>'open' OR (to_jsonb(NEW)-ARRAY['status','finished_at','finished_in_xid','result','attempts','next_attempt_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','finished_at','finished_in_xid','result','attempts','next_attempt_at']) THEN RAISE EXCEPTION 'Proposal history is immutable' USING ERRCODE='55000'; END IF;
 IF NEW.finished_in_xid IS NOT NULL AND NEW.finished_in_xid<>txid_current() THEN RAISE EXCEPTION 'Invalid civic finalization' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER civic_proposal_guard BEFORE INSERT OR UPDATE ON civic_proposals FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_proposal();
CREATE FUNCTION aether_guard_civic_elector() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.civic_proposals p JOIN public.local_councils c ON c.id=p.council_id JOIN public.characters a ON a.id=NEW.character_id WHERE p.id=NEW.proposal_id AND p.created_in_xid=txid_current() AND a.status='active' AND a.home_settlement_id=c.settlement_id AND a.world_id=c.world_id AND a.player_id IS NOT DISTINCT FROM NEW.player_id) THEN RAISE EXCEPTION 'Invalid opening electorate' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER civic_elector_guard BEFORE INSERT ON civic_electors FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_elector();
CREATE FUNCTION aether_guard_civic_vote() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE p public.civic_proposals%ROWTYPE;
BEGIN
 PERFORM 1 FROM public.characters WHERE id=NEW.character_id AND status='active' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Inactive voter' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT p FROM public.civic_proposals WHERE id=NEW.proposal_id FOR UPDATE;
 IF p.status<>'open' OR NEW.cast_at<p.started_at OR NEW.cast_at>=p.due_at THEN RAISE EXCEPTION 'Voting is closed' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER civic_vote_guard BEFORE INSERT ON civic_votes FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_vote();
REVOKE ALL ON FUNCTION aether_guard_civic_vote() FROM PUBLIC;
CREATE FUNCTION aether_guard_local_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['tax_rate_bps','revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['tax_rate_bps','revision']) OR NEW.revision<>OLD.revision+1 OR NOT EXISTS(SELECT 1 FROM public.civic_proposals WHERE council_id=OLD.id AND status='enacted' AND base_revision=OLD.revision AND finished_in_xid=txid_current() AND ((kind='market-tax' AND rate_bps=NEW.tax_rate_bps) OR (kind='workshop-expansion' AND NEW.tax_rate_bps=OLD.tax_rate_bps))) THEN RAISE EXCEPTION 'Policy requires an enacted ballot' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER local_policy_guard BEFORE UPDATE ON local_councils FOR EACH ROW EXECUTE FUNCTION aether_guard_local_policy();
CREATE FUNCTION aether_guard_public_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.capacity<>OLD.capacity AND (NEW.capacity<>OLD.capacity+1 OR NEW.capacity>4 OR NOT EXISTS(SELECT 1 FROM public.civic_proposals p JOIN public.local_councils c ON c.id=p.council_id WHERE c.settlement_id=OLD.settlement_id AND p.kind='workshop-expansion' AND p.status='enacted' AND p.target_capacity=NEW.capacity AND p.finished_in_xid=txid_current())) THEN RAISE EXCEPTION 'Capacity change requires public works' USING ERRCODE='23514'; END IF; RETURN NEW;
END; $$;
CREATE TRIGGER public_capacity_guard BEFORE UPDATE OF capacity ON production_sites FOR EACH ROW EXECUTE FUNCTION aether_guard_public_capacity();
--> statement-breakpoint
CREATE FUNCTION aether_assert_civic_money(receipt_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
CREATE FUNCTION aether_validate_civic_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t_id uuid; r_id uuid;
BEGIN
 IF TG_TABLE_NAME='civic_cash_movements' THEN PERFORM public.aether_assert_civic_money(NEW.id); RETURN NULL; END IF;
 IF TG_TABLE_NAME='ledger_entries' THEN t_id:=NEW.transaction_id; ELSE t_id:=NEW.id; END IF;
 IF EXISTS(SELECT 1 FROM public.ledger_transactions WHERE id=t_id AND kind='civic') OR EXISTS(SELECT 1 FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=t_id AND a.kind='civic') THEN SELECT id INTO STRICT r_id FROM public.civic_cash_movements WHERE transaction_id=t_id; PERFORM public.aether_assert_civic_money(r_id); END IF; RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER civic_cash_complete AFTER INSERT ON civic_cash_movements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_civic_money();
CREATE CONSTRAINT TRIGGER civic_posting_complete AFTER INSERT ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_civic_money();
CREATE CONSTRAINT TRIGGER civic_entry_complete AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_civic_money();
CREATE FUNCTION aether_validate_market_levy() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE o public.market_orders%ROWTYPE; l public.civic_market_levies%ROWTYPE; c public.local_councils%ROWTYPE; t public.ledger_transactions%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='market_orders' THEN IF NEW.status<>'filled' THEN RETURN NULL; END IF; o:=NEW; ELSE SELECT * INTO STRICT o FROM public.market_orders WHERE id=NEW.order_id; END IF;
 SELECT * INTO STRICT t FROM public.ledger_transactions WHERE id=o.transaction_id;
 IF t.created_in_xid<>txid_current() AND TG_TABLE_NAME='market_orders' THEN RETURN NULL; END IF;
 SELECT * INTO STRICT l FROM public.civic_market_levies WHERE order_id=o.id; SELECT * INTO STRICT c FROM public.local_councils WHERE id=l.council_id;
 IF o.status<>'filled' OR o.settlement_id<>c.settlement_id OR l.gross::numeric<>o.quantity::numeric*o.unit_price OR l.created_in_xid<>t.created_in_xid OR (l.created_in_xid=txid_current() AND l.rate_bps<>c.tax_rate_bps) OR (l.amount>0 AND NOT EXISTS(SELECT 1 FROM public.civic_cash_movements WHERE order_id=o.id AND kind='sales-tax' AND amount=l.amount)) OR (l.amount=0 AND EXISTS(SELECT 1 FROM public.civic_cash_movements WHERE order_id=o.id)) THEN RAISE EXCEPTION 'Invalid market tax snapshot' USING ERRCODE='23514'; END IF; RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER civic_trade_levy AFTER INSERT OR UPDATE ON market_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_market_levy();
CREATE CONSTRAINT TRIGGER civic_levy_complete AFTER INSERT ON civic_market_levies DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aether_validate_market_levy();
--> statement-breakpoint
CREATE TRIGGER civic_electors_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON civic_electors FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER civic_votes_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON civic_votes FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER civic_cash_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON civic_cash_movements FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER civic_levies_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON civic_market_levies FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER civic_proposals_no_delete BEFORE DELETE OR TRUNCATE ON civic_proposals FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
CREATE TRIGGER local_councils_no_delete BEFORE DELETE OR TRUNCATE ON local_councils FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
