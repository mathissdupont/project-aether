BEGIN;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM citizenship_applications) OR EXISTS(SELECT 1 FROM campaign_meetings) OR EXISTS(SELECT 1 FROM campaign_endorsements) OR EXISTS(SELECT 1 FROM state_votes WHERE reason IS NOT NULL) THEN RAISE EXCEPTION 'Participation history exists; use a forward repair or verified backup'; END IF; END $$;
DROP FUNCTION IF EXISTS aether_guard_citizenship_application(),aether_guard_citizenship_grant(),aether_assert_admission(),aether_guard_campaign_meeting(),aether_guard_campaign_endorsement() CASCADE;
DROP TRIGGER citizenships_append_only ON citizenships;
DROP TABLE campaign_endorsements,campaign_meetings,citizenship_applications;
DROP INDEX one_citizenship_per_character;
ALTER TABLE state_votes DROP COLUMN reason;
COMMIT;
