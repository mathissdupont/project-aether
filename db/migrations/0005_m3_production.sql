CREATE TABLE "production_inputs" (
	"job_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	CONSTRAINT "production_inputs_job_id_reservation_id_pk" PRIMARY KEY("job_id","reservation_id"),
	CONSTRAINT "production_inputs_reservation_id_unique" UNIQUE("reservation_id")
);
--> statement-breakpoint
CREATE TABLE "production_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"recipe_id" text NOT NULL,
	"recipe_version" integer NOT NULL,
	"definition" jsonb NOT NULL,
	"batches" integer NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"result_operation_id" uuid,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "production_jobs_result_operation_id_unique" UNIQUE("result_operation_id"),
	CONSTRAINT "production_batches" CHECK ("production_jobs"."batches">=1 AND "production_jobs"."batches"<=100),
	CONSTRAINT "production_job_times" CHECK ("production_jobs"."due_at">"production_jobs"."started_at" AND "production_jobs"."next_attempt_at">="production_jobs"."due_at" AND ("production_jobs"."finished_at" IS NULL OR "production_jobs"."finished_at">="production_jobs"."started_at")),
	CONSTRAINT "production_attempts" CHECK ("production_jobs"."attempts">=0 AND "production_jobs"."attempts"<=5),
	CONSTRAINT "production_job_status" CHECK (("production_jobs"."status"='running' AND "production_jobs"."finished_at" IS NULL AND "production_jobs"."result_operation_id" IS NULL) OR ("production_jobs"."status" IN ('completed','cancelled','failed') AND "production_jobs"."finished_at" IS NOT NULL AND "production_jobs"."result_operation_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "production_outputs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"inventory_id" uuid NOT NULL,
	"quantity" bigint NOT NULL,
	"status" text DEFAULT 'held' NOT NULL,
	CONSTRAINT "production_output_quantity" CHECK ("production_outputs"."quantity">0),
	CONSTRAINT "production_output_status" CHECK ("production_outputs"."status" IN ('held','consumed','released'))
);
--> statement-breakpoint
CREATE TABLE "production_recipes" (
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"definition" jsonb NOT NULL,
	CONSTRAINT "production_recipes_id_version_pk" PRIMARY KEY("id","version"),
	CONSTRAINT "recipe_version_positive" CHECK ("production_recipes"."version">0)
);
--> statement-breakpoint
CREATE TABLE "production_sites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity" integer DEFAULT 2 NOT NULL,
	"technology" text DEFAULT 'early-civilization-v1' NOT NULL,
	CONSTRAINT "production_sites_settlement_id_unique" UNIQUE("settlement_id"),
	CONSTRAINT "production_site_capacity" CHECK ("production_sites"."capacity">0 AND "production_sites"."capacity"<=100)
);
--> statement-breakpoint
CREATE TABLE "production_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"quantity" bigint NOT NULL,
	"status" text DEFAULT 'held' NOT NULL,
	CONSTRAINT "production_sources_job_id_unique" UNIQUE("job_id"),
	CONSTRAINT "production_source_quantity" CHECK ("production_sources"."quantity">0),
	CONSTRAINT "production_source_status" CHECK ("production_sources"."status" IN ('held','consumed','released'))
);
--> statement-breakpoint
ALTER TABLE "inventory_movements" DROP CONSTRAINT "inventory_movement_nonzero";--> statement-breakpoint
ALTER TABLE "inventory_operations" DROP CONSTRAINT "inventory_operation_kind";--> statement-breakpoint
ALTER TABLE "inventories" ADD COLUMN "incoming" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD COLUMN "incoming_delta" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD COLUMN "production_job_id" uuid;--> statement-breakpoint
ALTER TABLE "production_inputs" ADD CONSTRAINT "production_inputs_job_id_production_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."production_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_inputs" ADD CONSTRAINT "production_inputs_reservation_id_stock_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."stock_reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_site_id_production_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."production_sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_result_operation_id_inventory_operations_id_fk" FOREIGN KEY ("result_operation_id") REFERENCES "public"."inventory_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_recipe_id_recipe_version_production_recipes_id_version_fk" FOREIGN KEY ("recipe_id","recipe_version") REFERENCES "public"."production_recipes"("id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_outputs" ADD CONSTRAINT "production_outputs_job_id_production_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."production_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_outputs" ADD CONSTRAINT "production_outputs_inventory_id_inventories_id_fk" FOREIGN KEY ("inventory_id") REFERENCES "public"."inventories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_sites" ADD CONSTRAINT "production_sites_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_sites" ADD CONSTRAINT "production_sites_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_sources" ADD CONSTRAINT "production_sources_job_id_production_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."production_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_sources" ADD CONSTRAINT "production_sources_resource_id_resource_deposits_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resource_deposits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_production_per_character" ON "production_jobs" USING btree ("character_id") WHERE "production_jobs"."status"='running';--> statement-breakpoint
CREATE INDEX "production_due_idx" ON "production_jobs" USING btree ("next_attempt_at","id") WHERE "production_jobs"."status"='running';--> statement-breakpoint
CREATE UNIQUE INDEX "production_output_per_inventory" ON "production_outputs" USING btree ("job_id","inventory_id");--> statement-breakpoint
CREATE INDEX "production_resource_usage_idx" ON "production_sources" USING btree ("resource_id","status");--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operations_production_job_id_production_jobs_id_fk" FOREIGN KEY ("production_job_id") REFERENCES "public"."production_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventories" ADD CONSTRAINT "inventory_incoming_capacity" CHECK ("inventories"."incoming">=0 AND "inventories"."quantity"::numeric+"inventories"."incoming"<=9223372036854775807);--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movement_nonzero" CHECK ("inventory_movements"."delta"<>0 OR "inventory_movements"."reserved_delta"<>0 OR "inventory_movements"."incoming_delta"<>0);--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operation_job_link" CHECK (("inventory_operations"."kind" LIKE 'production-%')=("inventory_operations"."production_job_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operation_kind" CHECK ("inventory_operations"."kind" IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel'));