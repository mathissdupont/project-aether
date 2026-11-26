CREATE TABLE "npc_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"npc_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"tick_index" bigint NOT NULL,
	"algorithm_version" text NOT NULL,
	"random_seed" text NOT NULL,
	"observation_hash" text NOT NULL,
	"action" text NOT NULL,
	"outcome" text NOT NULL,
	"reason" text NOT NULL,
	"input" jsonb NOT NULL,
	"result" jsonb,
	"decided_at" timestamp with time zone NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "npc_decision_sequence_positive" CHECK ("npc_decisions"."sequence">0 AND "npc_decisions"."tick_index">=0),
	CONSTRAINT "npc_decision_action" CHECK ("npc_decisions"."action" IN ('produce','sell','buy','wait')),
	CONSTRAINT "npc_decision_outcome" CHECK ("npc_decisions"."outcome" IN ('applied','blocked','failed','idle'))
);
--> statement-breakpoint
ALTER TABLE "npc_profiles" ADD COLUMN "decision_sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "npc_decisions" ADD CONSTRAINT "npc_decisions_npc_id_npc_profiles_character_id_fk" FOREIGN KEY ("npc_id") REFERENCES "public"."npc_profiles"("character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "npc_decision_sequence_unique" ON "npc_decisions" USING btree ("npc_id","sequence");--> statement-breakpoint
CREATE INDEX "npc_decision_history_idx" ON "npc_decisions" USING btree ("npc_id","decided_at");