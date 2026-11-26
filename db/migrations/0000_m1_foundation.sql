CREATE TABLE "auth_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "character_lifecycle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"game_seconds" bigint NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "character_skills" (
	"character_id" uuid NOT NULL,
	"name" text NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "character_skills_character_id_name_pk" PRIMARY KEY("character_id","name"),
	CONSTRAINT "skill_level_positive" CHECK ("character_skills"."level" >= 1)
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" uuid NOT NULL,
	"player_id" uuid,
	"is_npc" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"settlement_id" uuid NOT NULL,
	"start_path" text NOT NULL,
	"birth_game_seconds" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_actor_kind" CHECK (("characters"."is_npc" AND "characters"."player_id" IS NULL) OR (NOT "characters"."is_npc" AND "characters"."player_id" IS NOT NULL)),
	CONSTRAINT "character_status" CHECK ("characters"."status" IN ('active','retired','dead')),
	CONSTRAINT "character_start_path" CHECK ("characters"."start_path" IN ('citizen','independent','stateless'))
);
--> statement-breakpoint
CREATE TABLE "citizenships" (
	"character_id" uuid NOT NULL,
	"state_id" uuid NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "citizenships_character_id_state_id_pk" PRIMARY KEY("character_id","state_id")
);
--> statement-breakpoint
CREATE TABLE "command_receipts" (
	"player_id" uuid NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "command_receipts_player_id_key_pk" PRIMARY KEY("player_id","key")
);
--> statement-breakpoint
CREATE TABLE "domain_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"actor_id" uuid,
	"province_id" uuid,
	"visibility" text DEFAULT 'public' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"game_seconds" bigint NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"correction_event_id" uuid,
	"idempotency_key" text NOT NULL,
	CONSTRAINT "domain_events_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "event_visibility" CHECK ("domain_events"."visibility" IN ('public','private'))
);
--> statement-breakpoint
CREATE TABLE "local_accounts" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	CONSTRAINT "local_accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "npc_profiles" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"personality" jsonb NOT NULL,
	"goal" text NOT NULL,
	"next_decision_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "outbox_events_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "player_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_subject" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_profiles_auth_subject_unique" UNIQUE("auth_subject")
);
--> statement-breakpoint
CREATE TABLE "population_cohorts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"province_id" uuid NOT NULL,
	"occupation" text NOT NULL,
	"population" integer NOT NULL,
	CONSTRAINT "population_nonnegative" CHECK ("population_cohorts"."population" >= 0)
);
--> statement-breakpoint
CREATE TABLE "province_edges" (
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	CONSTRAINT "province_edges_from_id_to_id_pk" PRIMARY KEY("from_id","to_id"),
	CONSTRAINT "edge_canonical" CHECK ("province_edges"."from_id" < "province_edges"."to_id")
);
--> statement-breakpoint
CREATE TABLE "provinces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"name" text NOT NULL,
	"terrain" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resource_deposits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"province_id" uuid NOT NULL,
	"resource" text NOT NULL,
	"capacity" bigint NOT NULL,
	CONSTRAINT "capacity_nonnegative" CHECK ("resource_deposits"."capacity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"csrf_token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"province_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "settlement_kind" CHECK ("settlements"."kind" IN ('city','town','village'))
);
--> statement-breakpoint
CREATE TABLE "state_territories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state_id" uuid NOT NULL,
	"province_id" uuid NOT NULL,
	"relation" text NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_until" timestamp with time zone,
	CONSTRAINT "territory_relation" CHECK ("state_territories"."relation" IN ('sovereignty','control','claim'))
);
--> statement-breakpoint
CREATE TABLE "states" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"color" text NOT NULL,
	"government" text NOT NULL,
	"capital_id" uuid NOT NULL,
	CONSTRAINT "state_kind" CHECK ("states"."kind" IN ('established', 'city'))
);
--> statement-breakpoint
CREATE TABLE "world_ticks" (
	"world_id" uuid NOT NULL,
	"tick_index" bigint NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"algorithm_version" text NOT NULL,
	CONSTRAINT "world_ticks_world_id_tick_index_pk" PRIMARY KEY("world_id","tick_index"),
	CONSTRAINT "tick_nonnegative" CHECK ("world_ticks"."tick_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "worlds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"seed" text NOT NULL,
	"seed_version" text NOT NULL,
	"real_epoch" timestamp with time zone NOT NULL,
	"speed" integer DEFAULT 4 NOT NULL,
	CONSTRAINT "world_speed_positive" CHECK ("worlds"."speed" > 0)
);
--> statement-breakpoint
ALTER TABLE "character_lifecycle" ADD CONSTRAINT "character_lifecycle_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_skills" ADD CONSTRAINT "character_skills_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citizenships" ADD CONSTRAINT "citizenships_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "citizenships" ADD CONSTRAINT "citizenships_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "command_receipts" ADD CONSTRAINT "command_receipts_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_accounts" ADD CONSTRAINT "local_accounts_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_profiles" ADD CONSTRAINT "npc_profiles_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_event_id_domain_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."domain_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "population_cohorts" ADD CONSTRAINT "population_cohorts_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "province_edges" ADD CONSTRAINT "province_edges_from_id_provinces_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "province_edges" ADD CONSTRAINT "province_edges_to_id_provinces_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provinces" ADD CONSTRAINT "provinces_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource_deposits" ADD CONSTRAINT "resource_deposits_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_territories" ADD CONSTRAINT "state_territories_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_territories" ADD CONSTRAINT "state_territories_province_id_provinces_id_fk" FOREIGN KEY ("province_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "states" ADD CONSTRAINT "states_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "states" ADD CONSTRAINT "states_capital_id_provinces_id_fk" FOREIGN KEY ("capital_id") REFERENCES "public"."provinces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "world_ticks" ADD CONSTRAINT "world_ticks_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_character_per_player" ON "characters" USING btree ("player_id") WHERE "characters"."status" = 'active' AND "characters"."player_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "events_world_time_idx" ON "domain_events" USING btree ("world_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "current_territory_per_relation" ON "state_territories" USING btree ("province_id","relation") WHERE "state_territories"."valid_until" IS NULL AND "state_territories"."relation" <> 'claim';--> statement-breakpoint
CREATE UNIQUE INDEX "territory_claim_unique" ON "state_territories" USING btree ("province_id","state_id","relation") WHERE "state_territories"."valid_until" IS NULL;