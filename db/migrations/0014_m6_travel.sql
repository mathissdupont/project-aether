CREATE TABLE "journeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"duration_game_seconds" integer NOT NULL,
	"status" text DEFAULT 'travelling' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	"finished_in_xid" bigint,
	CONSTRAINT "journey_times" CHECK ("journeys"."due_at">"journeys"."started_at" AND "journeys"."next_attempt_at">="journeys"."due_at" AND ("journeys"."finished_at" IS NULL OR "journeys"."finished_at">="journeys"."started_at")),
	CONSTRAINT "journey_attempts" CHECK ("journeys"."attempts">=0 AND "journeys"."attempts"<=5),
	CONSTRAINT "journey_status" CHECK (("journeys"."status"='travelling' AND "journeys"."finished_at" IS NULL AND "journeys"."finished_in_xid" IS NULL) OR ("journeys"."status" IN ('arrived','cancelled','failed') AND "journeys"."finished_at" IS NOT NULL AND "journeys"."finished_in_xid" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "travel_cargo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journey_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"destination_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"quantity" bigint NOT NULL,
	"hold_operation_id" uuid NOT NULL,
	"final_operation_id" uuid,
	CONSTRAINT "travel_cargo_reservation_id_unique" UNIQUE("reservation_id"),
	CONSTRAINT "travel_cargo_hold_operation_id_unique" UNIQUE("hold_operation_id"),
	CONSTRAINT "travel_cargo_final_operation_id_unique" UNIQUE("final_operation_id"),
	CONSTRAINT "cargo_quantity" CHECK ("travel_cargo"."quantity">0 AND "travel_cargo"."quantity"<=20)
);
--> statement-breakpoint
CREATE TABLE "travel_routes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"duration_game_seconds" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"path" jsonb NOT NULL,
	CONSTRAINT "route_definition" CHECK ("travel_routes"."from_id"<"travel_routes"."to_id" AND "travel_routes"."kind" IN ('land','sea') AND "travel_routes"."duration_game_seconds">0 AND "travel_routes"."version">0)
);
--> statement-breakpoint
ALTER TABLE "inventory_operations" DROP CONSTRAINT "inventory_operation_kind";--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "home_settlement_id" uuid DEFAULT NULL;
UPDATE "characters" SET "home_settlement_id"="settlement_id";
ALTER TABLE "characters" ALTER COLUMN "home_settlement_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD COLUMN "transport_cargo_id" uuid;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_route_id_travel_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."travel_routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_from_id_settlements_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_to_id_settlements_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_journey_id_journeys_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journeys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_source_id_inventories_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."inventories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_destination_id_inventories_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."inventories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_reservation_id_stock_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."stock_reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_hold_operation_id_inventory_operations_id_fk" FOREIGN KEY ("hold_operation_id") REFERENCES "public"."inventory_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_cargo" ADD CONSTRAINT "travel_cargo_final_operation_id_inventory_operations_id_fk" FOREIGN KEY ("final_operation_id") REFERENCES "public"."inventory_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_routes" ADD CONSTRAINT "travel_routes_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_routes" ADD CONSTRAINT "travel_routes_from_id_settlements_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_routes" ADD CONSTRAINT "travel_routes_to_id_settlements_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_journey" ON "journeys" USING btree ("character_id") WHERE "journeys"."status"='travelling';--> statement-breakpoint
CREATE INDEX "journey_due" ON "journeys" USING btree ("next_attempt_at","id") WHERE "journeys"."status"='travelling';--> statement-breakpoint
CREATE UNIQUE INDEX "journey_item_source" ON "travel_cargo" USING btree ("journey_id","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "route_pair_version" ON "travel_routes" USING btree ("from_id","to_id","version");--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_home_settlement_id_settlements_id_fk" FOREIGN KEY ("home_settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operations_transport_cargo_id_travel_cargo_id_fk" FOREIGN KEY ("transport_cargo_id") REFERENCES "public"."travel_cargo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operations_transport_cargo_id_unique" UNIQUE("transport_cargo_id");--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "transport_operation_link" CHECK (("inventory_operations"."kind"='transport')=("inventory_operations"."transport_cargo_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operation_kind" CHECK ("inventory_operations"."kind" IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel','transport'));