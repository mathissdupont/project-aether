DROP TRIGGER IF EXISTS domain_events_append_only ON domain_events;
DROP TRIGGER IF EXISTS character_lifecycle_append_only ON character_lifecycle;
DROP FUNCTION IF EXISTS aether_reject_history_change();
ALTER TABLE domain_events DROP CONSTRAINT IF EXISTS correction_event_fk;
