-- Check location when a delivery is written, while allowing its immutable history
-- to remain valid after the seller travels elsewhere.
CREATE FUNCTION aether_guard_delivery_location() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE seller public.characters%ROWTYPE; destination uuid;
BEGIN
 SELECT * INTO STRICT seller FROM public.characters WHERE id=NEW.seller_id FOR UPDATE;
 SELECT p.settlement_id INTO STRICT destination FROM public.procurement_orders o JOIN public.procurement_programs p ON p.id=o.program_id WHERE o.id=NEW.order_id;
 IF seller.status<>'active' OR seller.settlement_id<>destination OR EXISTS(SELECT 1 FROM public.journeys WHERE character_id=seller.id AND status='travelling') THEN
  RAISE EXCEPTION 'Delivery requires presence at the local program' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER delivery_location_guard BEFORE INSERT ON procurement_deliveries FOR EACH ROW EXECUTE FUNCTION aether_guard_delivery_location();
REVOKE ALL ON FUNCTION aether_guard_delivery_location() FROM PUBLIC;
