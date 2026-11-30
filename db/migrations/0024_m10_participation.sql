CREATE TABLE "campaign_endorsements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"election_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"organization_id" uuid,
	"supporter_ids" uuid[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "campaign_supporter_count" CHECK (cardinality("campaign_endorsements"."supporter_ids") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE TABLE "campaign_meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"election_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"finished_at" timestamp with time zone,
	"finished_in_xid" bigint,
	"result" text,
	CONSTRAINT "campaign_meeting_state" CHECK ("campaign_meetings"."attempts" BETWEEN 0 AND 5 AND "campaign_meetings"."due_at">"campaign_meetings"."started_at" AND "campaign_meetings"."next_attempt_at">="campaign_meetings"."due_at" AND (("campaign_meetings"."status"='running' AND "campaign_meetings"."finished_at" IS NULL AND "campaign_meetings"."finished_in_xid" IS NULL) OR ("campaign_meetings"."status" IN ('completed','cancelled','failed') AND "campaign_meetings"."finished_at" IS NOT NULL AND "campaign_meetings"."finished_at">="campaign_meetings"."started_at" AND "campaign_meetings"."finished_in_xid" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "citizenship_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"state_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"finished_at" timestamp with time zone,
	"finished_in_xid" bigint,
	"result" text,
	CONSTRAINT "citizenship_application_state" CHECK ("citizenship_applications"."attempts" BETWEEN 0 AND 5 AND "citizenship_applications"."due_at">"citizenship_applications"."started_at" AND "citizenship_applications"."next_attempt_at">="citizenship_applications"."due_at" AND (("citizenship_applications"."status"='pending' AND "citizenship_applications"."finished_at" IS NULL AND "citizenship_applications"."finished_in_xid" IS NULL) OR ("citizenship_applications"."status" IN ('accepted','cancelled','ineligible','failed') AND "citizenship_applications"."finished_at" IS NOT NULL AND "citizenship_applications"."finished_at">="citizenship_applications"."started_at" AND "citizenship_applications"."finished_in_xid" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "state_votes" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "campaign_endorsements" ADD CONSTRAINT "campaign_endorsements_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_endorsements" ADD CONSTRAINT "campaign_endorsements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_endorsements" ADD CONSTRAINT "campaign_endorsements_election_id_candidate_id_state_candidates_election_id_character_id_fk" FOREIGN KEY ("election_id","candidate_id") REFERENCES "public"."state_candidates"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_endorsements" ADD CONSTRAINT "campaign_endorsements_election_id_actor_id_state_electors_election_id_character_id_fk" FOREIGN KEY ("election_id","actor_id") REFERENCES "public"."state_electors"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_meetings" ADD CONSTRAINT "campaign_meetings_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_meetings" ADD CONSTRAINT "campaign_meetings_election_id_candidate_id_state_candidates_election_id_character_id_fk" FOREIGN KEY ("election_id","candidate_id") REFERENCES "public"."state_candidates"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citizenship_applications" ADD CONSTRAINT "citizenship_applications_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citizenship_applications" ADD CONSTRAINT "citizenship_applications_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citizenship_applications" ADD CONSTRAINT "citizenship_applications_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_personal_campaign_endorsement" ON "campaign_endorsements" USING btree ("election_id","actor_id") WHERE "campaign_endorsements"."organization_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_organization_campaign_endorsement" ON "campaign_endorsements" USING btree ("election_id","organization_id") WHERE "campaign_endorsements"."organization_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_meeting_per_candidate_settlement" ON "campaign_meetings" USING btree ("election_id","candidate_id","settlement_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_running_campaign_meeting" ON "campaign_meetings" USING btree ("candidate_id") WHERE "campaign_meetings"."status"='running';--> statement-breakpoint
CREATE INDEX "campaign_meeting_due" ON "campaign_meetings" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_pending_citizenship_application" ON "citizenship_applications" USING btree ("character_id") WHERE "citizenship_applications"."status"='pending';--> statement-breakpoint
CREATE INDEX "citizenship_application_due" ON "citizenship_applications" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_citizenship_per_character" ON "citizenships" USING btree ("character_id");