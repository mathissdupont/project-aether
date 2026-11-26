CREATE TABLE "procurement_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"quantity" bigint NOT NULL,
	"payment" bigint NOT NULL,
	"transaction_id" uuid NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "procurement_deliveries_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "procurement_delivery_positive" CHECK ("procurement_deliveries"."quantity">0 AND "procurement_deliveries"."quantity"<=20 AND "procurement_deliveries"."payment">0)
);
--> statement-breakpoint
CREATE TABLE "procurement_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"program_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"unit_price" bigint NOT NULL,
	"target" bigint NOT NULL,
	"delivered" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "procurement_order_quantities" CHECK ("procurement_orders"."unit_price">0 AND "procurement_orders"."target">0 AND "procurement_orders"."delivered">=0 AND "procurement_orders"."delivered"<="procurement_orders"."target")
);
--> statement-breakpoint
CREATE TABLE "procurement_programs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"buyer_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"initial_budget" bigint NOT NULL,
	"version" text NOT NULL,
	CONSTRAINT "procurement_programs_settlement_id_unique" UNIQUE("settlement_id"),
	CONSTRAINT "procurement_programs_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "procurement_budget_positive" CHECK ("procurement_programs"."initial_budget">0)
);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_account_kind";--> statement-breakpoint
ALTER TABLE "ledger_transactions" DROP CONSTRAINT "ledger_transaction_kind";--> statement-breakpoint
ALTER TABLE "procurement_deliveries" ADD CONSTRAINT "procurement_deliveries_id_inventory_operations_id_fk" FOREIGN KEY ("id") REFERENCES "public"."inventory_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_deliveries" ADD CONSTRAINT "procurement_deliveries_order_id_procurement_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."procurement_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_deliveries" ADD CONSTRAINT "procurement_deliveries_seller_id_characters_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_deliveries" ADD CONSTRAINT "procurement_deliveries_transaction_id_ledger_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_orders" ADD CONSTRAINT "procurement_orders_program_id_procurement_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."procurement_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_orders" ADD CONSTRAINT "procurement_orders_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_programs" ADD CONSTRAINT "procurement_programs_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_programs" ADD CONSTRAINT "procurement_programs_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_programs" ADD CONSTRAINT "procurement_programs_buyer_id_characters_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_programs" ADD CONSTRAINT "procurement_programs_account_id_ledger_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "procurement_seller_history" ON "procurement_deliveries" USING btree ("seller_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "procurement_program_item" ON "procurement_orders" USING btree ("program_id","item_id");--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK (("ledger_accounts"."kind" = 'character' AND "ledger_accounts"."character_id" IS NOT NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL));--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transaction_kind" CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement'));