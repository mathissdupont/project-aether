-- Validate current permissions at write time without making historical ballots
-- depend on a voter's later retirement, location or a newer policy.
CREATE FUNCTION aether_guard_civic_cash_actor() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor public.characters%ROWTYPE; place uuid;
BEGIN
 IF NEW.kind='contribution' THEN
  SELECT * INTO STRICT actor FROM public.characters WHERE id=NEW.actor_id FOR UPDATE;
  SELECT settlement_id INTO STRICT place FROM public.local_councils WHERE id=NEW.council_id;
  IF actor.status<>'active' OR actor.settlement_id<>place OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=actor.id AND status='travelling') THEN RAISE EXCEPTION 'Contribution requires local presence' USING ERRCODE='23514'; END IF;
 END IF; RETURN NEW;
END; $$;
CREATE TRIGGER civic_cash_actor_guard BEFORE INSERT ON civic_cash_movements FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_cash_actor();
REVOKE ALL ON FUNCTION aether_guard_civic_cash_actor() FROM PUBLIC;
CREATE FUNCTION aether_guard_civic_opening() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.local_councils%ROWTYPE; capacity integer;
BEGIN
 SELECT * INTO STRICT c FROM public.local_councils WHERE id=NEW.council_id FOR UPDATE;
 SELECT s.capacity INTO STRICT capacity FROM public.production_sites s WHERE s.settlement_id=c.settlement_id;
 IF NEW.status<>'open' OR NEW.base_revision<>c.revision OR (NEW.kind='market-tax' AND NEW.rate_bps=c.tax_rate_bps) OR (NEW.kind='workshop-expansion' AND (capacity>=4 OR NEW.target_capacity<>capacity+1)) OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=NEW.proposer_id AND status='travelling') THEN RAISE EXCEPTION 'Invalid initial civic proposal' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER civic_opening_guard BEFORE INSERT ON civic_proposals FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_opening();
REVOKE ALL ON FUNCTION aether_guard_civic_opening() FROM PUBLIC;
ALTER TABLE civic_proposals ADD CONSTRAINT civic_required_fields CHECK((kind<>'market-tax' OR rate_bps IS NOT NULL) AND (kind<>'workshop-expansion' OR target_capacity IS NOT NULL) AND (status='open' OR finished_at IS NOT NULL) AND (status<>'failed' OR attempts=5));
CREATE FUNCTION aether_guard_civic_levy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.local_councils%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM public.local_councils WHERE id=NEW.council_id FOR UPDATE;
 IF NEW.rate_bps<>c.tax_rate_bps OR NOT EXISTS(SELECT 1 FROM public.market_orders o JOIN public.ledger_transactions t ON t.id=o.transaction_id WHERE o.id=NEW.order_id AND o.status='filled' AND o.settlement_id=c.settlement_id AND t.world_id=c.world_id AND t.created_in_xid=txid_current()) THEN RAISE EXCEPTION 'Tax snapshot requires a current local trade' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER civic_levy_guard BEFORE INSERT ON civic_market_levies FOR EACH ROW EXECUTE FUNCTION aether_guard_civic_levy();
REVOKE ALL ON FUNCTION aether_guard_civic_levy() FROM PUBLIC;
