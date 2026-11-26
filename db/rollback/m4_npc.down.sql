-- Only before any NPC decision history exists. Economic history must never be erased.
BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM npc_decisions) THEN RAISE EXCEPTION 'NPC decision history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_guard_npc_decision(),aether_guard_npc_schedule(),aether_validate_npc_schedule() CASCADE;
DROP TABLE npc_decisions;
DROP INDEX IF EXISTS npc_due_idx;
ALTER TABLE npc_profiles DROP CONSTRAINT npc_sequence_nonnegative;
ALTER TABLE npc_profiles DROP COLUMN decision_sequence;
COMMIT;
