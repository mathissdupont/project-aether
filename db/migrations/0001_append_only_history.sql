CREATE FUNCTION aether_reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'History is append-only; insert a correction event instead' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER domain_events_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON domain_events
FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
CREATE TRIGGER character_lifecycle_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON character_lifecycle
FOR EACH STATEMENT EXECUTE FUNCTION aether_reject_history_change();
--> statement-breakpoint
ALTER TABLE domain_events ADD CONSTRAINT correction_event_fk FOREIGN KEY (correction_event_id) REFERENCES domain_events(id);
