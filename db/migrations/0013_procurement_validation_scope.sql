CREATE OR REPLACE FUNCTION aether_assert_procurement_program(program_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.procurement_programs%ROWTYPE; a public.ledger_accounts%ROWTYPE; funded numeric; spent numeric; demand numeric;
BEGIN
 SELECT * INTO STRICT p FROM public.procurement_programs WHERE id=program_id;
 SELECT * INTO STRICT a FROM public.ledger_accounts WHERE id=p.account_id;
 IF a.kind<>'procurement' OR a.character_id IS NOT NULL OR a.world_id<>p.world_id OR NOT EXISTS(
   SELECT 1 FROM public.characters c WHERE c.id=p.buyer_id AND c.is_npc AND c.world_id=p.world_id AND c.settlement_id=p.settlement_id) THEN
   RAISE EXCEPTION 'Invalid procurement owner/account' USING ERRCODE='23514'; END IF;
 SELECT COALESCE(sum(e.delta),0) INTO funded FROM public.ledger_entries e JOIN public.ledger_transactions t ON t.id=e.transaction_id WHERE e.account_id=a.id AND t.kind='issuance';
 SELECT COALESCE(sum(d.payment),0) INTO spent FROM public.procurement_deliveries d JOIN public.procurement_orders o ON o.id=d.order_id WHERE o.program_id=p.id;
 SELECT COALESCE(sum(target::numeric*unit_price),0) INTO demand FROM public.procurement_orders WHERE procurement_orders.program_id=p.id;
 IF funded<>p.initial_budget OR a.balance::numeric<>p.initial_budget::numeric-spent OR demand<>p.initial_budget THEN
   RAISE EXCEPTION 'Procurement budget does not reconcile' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.procurement_orders o WHERE o.program_id=p.id AND o.delivered::numeric<>(SELECT COALESCE(sum(quantity),0) FROM public.procurement_deliveries WHERE order_id=o.id)) THEN
   RAISE EXCEPTION 'Procurement delivered cache mismatch' USING ERRCODE='23514'; END IF;
END; $$;

