CREATE TABLE "civic_cash_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"council_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"transaction_id" uuid NOT NULL,
	"order_id" uuid,
	"proposal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "civic_cash_movements_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "civic_cash_movements_order_id_unique" UNIQUE("order_id"),
	CONSTRAINT "civic_cash_movements_proposal_id_unique" UNIQUE("proposal_id"),
	CONSTRAINT "civic_cash_kind" CHECK ("civic_cash_movements"."amount">0 AND (("civic_cash_movements"."kind"='contribution' AND "civic_cash_movements"."order_id" IS NULL AND "civic_cash_movements"."proposal_id" IS NULL) OR ("civic_cash_movements"."kind"='sales-tax' AND "civic_cash_movements"."order_id" IS NOT NULL AND "civic_cash_movements"."proposal_id" IS NULL) OR ("civic_cash_movements"."kind"='public-works' AND "civic_cash_movements"."order_id" IS NULL AND "civic_cash_movements"."proposal_id" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "civic_electors" (
	"proposal_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"player_id" uuid,
	CONSTRAINT "civic_electors_proposal_id_character_id_pk" PRIMARY KEY("proposal_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "civic_market_levies" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"council_id" uuid NOT NULL,
	"rate_bps" integer NOT NULL,
	"gross" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "civic_tax_calculation" CHECK ("civic_market_levies"."rate_bps" BETWEEN 0 AND 1000 AND "civic_market_levies"."rate_bps"%100=0 AND "civic_market_levies"."gross">0 AND "civic_market_levies"."amount"=floor("civic_market_levies"."gross"::numeric*"civic_market_levies"."rate_bps"/10000))
);
--> statement-breakpoint
CREATE TABLE "civic_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"council_id" uuid NOT NULL,
	"proposer_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"rate_bps" integer,
	"target_capacity" integer,
	"cost" bigint DEFAULT 0 NOT NULL,
	"base_revision" integer NOT NULL,
	"eligible_count" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"result" text,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"finished_in_xid" bigint,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "civic_proposal_definition" CHECK (length("civic_proposals"."title") BETWEEN 8 AND 120 AND "civic_proposals"."eligible_count">0 AND "civic_proposals"."base_revision">=0 AND (("civic_proposals"."kind"='market-tax' AND "civic_proposals"."rate_bps" BETWEEN 0 AND 1000 AND "civic_proposals"."rate_bps"%100=0 AND "civic_proposals"."target_capacity" IS NULL AND "civic_proposals"."cost"=0) OR ("civic_proposals"."kind"='workshop-expansion' AND "civic_proposals"."rate_bps" IS NULL AND "civic_proposals"."target_capacity" IN (3,4) AND "civic_proposals"."cost"=("civic_proposals"."target_capacity"-2)*80))),
	CONSTRAINT "civic_proposal_state" CHECK ("civic_proposals"."attempts" BETWEEN 0 AND 5 AND "civic_proposals"."due_at">"civic_proposals"."started_at" AND "civic_proposals"."next_attempt_at">="civic_proposals"."due_at" AND (("civic_proposals"."status"='open' AND "civic_proposals"."finished_at" IS NULL AND "civic_proposals"."finished_in_xid" IS NULL) OR ("civic_proposals"."status" IN ('enacted','rejected','blocked','failed') AND "civic_proposals"."finished_at">="civic_proposals"."due_at" AND "civic_proposals"."finished_in_xid" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "civic_votes" (
	"proposal_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"cast_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "civic_votes_proposal_id_character_id_pk" PRIMARY KEY("proposal_id","character_id"),
	CONSTRAINT "civic_vote_choice" CHECK ("civic_votes"."choice" IN ('yes','no','abstain'))
);
--> statement-breakpoint
CREATE TABLE "local_councils" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"contractor_id" uuid NOT NULL,
	"tax_rate_bps" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "local_councils_settlement_id_unique" UNIQUE("settlement_id"),
	CONSTRAINT "civic_policy_bounds" CHECK ("local_councils"."tax_rate_bps" BETWEEN 0 AND 1000 AND "local_councils"."tax_rate_bps"%100=0 AND "local_councils"."revision">=0)
);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_account_kind";--> statement-breakpoint
ALTER TABLE "ledger_transactions" DROP CONSTRAINT "ledger_transaction_kind";--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD COLUMN "council_id" uuid;--> statement-breakpoint
ALTER TABLE "civic_cash_movements" ADD CONSTRAINT "civic_cash_movements_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_cash_movements" ADD CONSTRAINT "civic_cash_movements_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_cash_movements" ADD CONSTRAINT "civic_cash_movements_transaction_id_ledger_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_cash_movements" ADD CONSTRAINT "civic_cash_movements_order_id_market_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."market_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_cash_movements" ADD CONSTRAINT "civic_cash_movements_proposal_id_civic_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."civic_proposals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_electors" ADD CONSTRAINT "civic_electors_proposal_id_civic_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."civic_proposals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_electors" ADD CONSTRAINT "civic_electors_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_electors" ADD CONSTRAINT "civic_electors_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_market_levies" ADD CONSTRAINT "civic_market_levies_order_id_market_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."market_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_market_levies" ADD CONSTRAINT "civic_market_levies_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_proposals" ADD CONSTRAINT "civic_proposals_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_proposals" ADD CONSTRAINT "civic_proposals_proposer_id_characters_id_fk" FOREIGN KEY ("proposer_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "civic_votes" ADD CONSTRAINT "civic_votes_proposal_id_character_id_civic_electors_proposal_id_character_id_fk" FOREIGN KEY ("proposal_id","character_id") REFERENCES "public"."civic_electors"("proposal_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_councils" ADD CONSTRAINT "local_councils_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_councils" ADD CONSTRAINT "local_councils_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local_councils" ADD CONSTRAINT "local_councils_contractor_id_characters_id_fk" FOREIGN KEY ("contractor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_account_per_local_ballot" ON "civic_electors" USING btree ("proposal_id","player_id") WHERE "civic_electors"."player_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_local_proposal" ON "civic_proposals" USING btree ("council_id") WHERE "civic_proposals"."status"='open';--> statement-breakpoint
CREATE INDEX "civic_due" ON "civic_proposals" USING btree ("next_attempt_at") WHERE "civic_proposals"."status"='open';--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_council_id_unique" UNIQUE("council_id");--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK ((("ledger_accounts"."kind"='character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL)) AND "ledger_accounts"."council_id" IS NULL OR ("ledger_accounts"."kind"='civic' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transaction_kind" CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement','organization','civic'));