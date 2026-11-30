CREATE TABLE "construction_materials" (
	"project_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	CONSTRAINT "construction_materials_project_id_reservation_id_pk" PRIMARY KEY("project_id","reservation_id"),
	CONSTRAINT "construction_materials_reservation_id_unique" UNIQUE("reservation_id")
);
--> statement-breakpoint
CREATE TABLE "construction_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"transaction_id" uuid NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "construction_payments_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "construction_payment_definition" CHECK ("construction_payments"."stage" IN ('fund','pay','refund') AND "construction_payments"."amount"=160)
);
--> statement-breakpoint
CREATE TABLE "construction_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposal_id" uuid NOT NULL,
	"council_id" uuid NOT NULL,
	"base_capacity" integer NOT NULL,
	"target_capacity" integer NOT NULL,
	"cost" bigint NOT NULL,
	"organization_id" uuid,
	"worker_id" uuid,
	"status" text DEFAULT 'awaiting' NOT NULL,
	"started_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"finished_in_xid" bigint,
	"started_in_xid" bigint,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	"result" text,
	CONSTRAINT "construction_projects_proposal_id_unique" UNIQUE("proposal_id"),
	CONSTRAINT "construction_definition" CHECK ("construction_projects"."base_capacity" BETWEEN 2 AND 4 AND "construction_projects"."target_capacity"="construction_projects"."base_capacity"+2 AND "construction_projects"."cost"=160 AND "construction_projects"."attempts" BETWEEN 0 AND 5),
	CONSTRAINT "construction_state" CHECK (("construction_projects"."status"='awaiting' AND "construction_projects"."organization_id" IS NULL AND "construction_projects"."worker_id" IS NULL AND "construction_projects"."started_at" IS NULL AND "construction_projects"."finished_at" IS NULL) OR ("construction_projects"."status" IN ('running','completed','cancelled','failed') AND "construction_projects"."organization_id" IS NOT NULL AND "construction_projects"."worker_id" IS NOT NULL AND "construction_projects"."started_at" IS NOT NULL AND "construction_projects"."due_at">"construction_projects"."started_at" AND "construction_projects"."next_attempt_at">="construction_projects"."due_at" AND "construction_projects"."started_in_xid" IS NOT NULL AND (("construction_projects"."status"='running' AND "construction_projects"."finished_at" IS NULL AND "construction_projects"."finished_in_xid" IS NULL) OR ("construction_projects"."status"<>'running' AND "construction_projects"."finished_at" IS NOT NULL AND "construction_projects"."finished_at">="construction_projects"."started_at" AND "construction_projects"."finished_in_xid" IS NOT NULL))))
);
--> statement-breakpoint
ALTER TABLE "civic_proposals" DROP CONSTRAINT "civic_proposal_definition";--> statement-breakpoint
ALTER TABLE "civic_proposals" DROP CONSTRAINT "civic_required_fields";--> statement-breakpoint
ALTER TABLE "inventory_operations" DROP CONSTRAINT "inventory_operation_kind";--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_account_kind";--> statement-breakpoint
ALTER TABLE "ledger_transactions" DROP CONSTRAINT "ledger_transaction_kind";--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD COLUMN "construction_project_id" uuid;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "construction_materials" ADD CONSTRAINT "construction_materials_project_id_construction_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."construction_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_materials" ADD CONSTRAINT "construction_materials_reservation_id_stock_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."stock_reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_payments" ADD CONSTRAINT "construction_payments_project_id_construction_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."construction_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_payments" ADD CONSTRAINT "construction_payments_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_payments" ADD CONSTRAINT "construction_payments_transaction_id_ledger_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_projects" ADD CONSTRAINT "construction_projects_proposal_id_civic_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."civic_proposals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_projects" ADD CONSTRAINT "construction_projects_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_projects" ADD CONSTRAINT "construction_projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "construction_projects" ADD CONSTRAINT "construction_projects_worker_id_characters_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_construction_payment_stage" ON "construction_payments" USING btree ("project_id","stage");--> statement-breakpoint
CREATE UNIQUE INDEX "one_unfinished_construction_per_council" ON "construction_projects" USING btree ("council_id") WHERE "construction_projects"."status" IN ('awaiting','running');--> statement-breakpoint
CREATE UNIQUE INDEX "one_construction_worker" ON "construction_projects" USING btree ("worker_id") WHERE "construction_projects"."status"='running';--> statement-breakpoint
CREATE INDEX "construction_due" ON "construction_projects" USING btree ("status","next_attempt_at");--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operations_construction_project_id_construction_projects_id_fk" FOREIGN KEY ("construction_project_id") REFERENCES "public"."construction_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_project_id_construction_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."construction_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_construction_operation_per_kind" ON "inventory_operations" USING btree ("construction_project_id","kind") WHERE "inventory_operations"."construction_project_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_project_id_unique" UNIQUE("project_id");--> statement-breakpoint
ALTER TABLE "civic_proposals" ADD CONSTRAINT "civic_proposal_definition" CHECK (length("civic_proposals"."title") BETWEEN 8 AND 120 AND "civic_proposals"."eligible_count">0 AND "civic_proposals"."base_revision">=0 AND (("civic_proposals"."kind"='market-tax' AND "civic_proposals"."rate_bps" BETWEEN 0 AND 1000 AND "civic_proposals"."rate_bps"%100=0 AND "civic_proposals"."target_capacity" IS NULL AND "civic_proposals"."cost"=0) OR ("civic_proposals"."kind"='workshop-expansion' AND "civic_proposals"."rate_bps" IS NULL AND "civic_proposals"."target_capacity" IN (3,4) AND "civic_proposals"."cost"=("civic_proposals"."target_capacity"-2)*80) OR ("civic_proposals"."kind"='workshop-building' AND "civic_proposals"."rate_bps" IS NULL AND "civic_proposals"."target_capacity" BETWEEN 4 AND 6 AND "civic_proposals"."cost"=160)));--> statement-breakpoint
ALTER TABLE "civic_proposals" ADD CONSTRAINT "civic_required_fields" CHECK (("civic_proposals"."kind"<>'market-tax' OR "civic_proposals"."rate_bps" IS NOT NULL) AND ("civic_proposals"."kind" NOT IN ('workshop-expansion','workshop-building') OR "civic_proposals"."target_capacity" IS NOT NULL) AND ("civic_proposals"."status"='open' OR "civic_proposals"."finished_at" IS NOT NULL) AND ("civic_proposals"."status"<>'failed' OR "civic_proposals"."attempts"=5));--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "construction_operation_link" CHECK (("inventory_operations"."kind" LIKE 'construction-%')=("inventory_operations"."construction_project_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operation_kind" CHECK ("inventory_operations"."kind" IN ('transfer','trade','hold','release','issuance','production-hold','production-complete','production-cancel','transport','construction-hold','construction-complete','construction-cancel'));--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK (((((("ledger_accounts"."kind"='character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL)) AND "ledger_accounts"."council_id" IS NULL) OR ("ledger_accounts"."kind"='civic' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NOT NULL)) AND "ledger_accounts"."state_id" IS NULL OR ("ledger_accounts"."kind"='state' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NULL AND "ledger_accounts"."state_id" IS NOT NULL)) AND "ledger_accounts"."project_id" IS NULL OR ("ledger_accounts"."kind"='construction' AND "ledger_accounts"."project_id" IS NOT NULL AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NULL AND "ledger_accounts"."state_id" IS NULL));--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transaction_kind" CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement','organization','civic','state','construction'));