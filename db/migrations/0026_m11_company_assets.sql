ALTER TABLE "inventories" ALTER COLUMN "character_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "inventories" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD COLUMN "market_order_id" uuid;--> statement-breakpoint
ALTER TABLE "market_orders" ADD COLUMN "seller_organization_id" uuid;--> statement-breakpoint
ALTER TABLE "market_orders" ADD COLUMN "buyer_organization_id" uuid;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "production_sites" ADD COLUMN "workshop_built" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_operations" ADD CONSTRAINT "inventory_operations_market_order_id_market_orders_id_fk" FOREIGN KEY ("market_order_id") REFERENCES "public"."market_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_orders" ADD CONSTRAINT "market_orders_seller_organization_id_organizations_id_fk" FOREIGN KEY ("seller_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_orders" ADD CONSTRAINT "market_orders_buyer_organization_id_organizations_id_fk" FOREIGN KEY ("buyer_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_jobs" ADD CONSTRAINT "production_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_organization_location_item" ON "inventories" USING btree ("organization_id","settlement_id","item_id");--> statement-breakpoint
ALTER TABLE "inventories" ADD CONSTRAINT "inventory_owner_kind" CHECK (num_nonnulls("inventories"."character_id","inventories"."organization_id")=1);