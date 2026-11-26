CREATE TABLE "organization_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"subject_id" uuid,
	"type" text NOT NULL,
	"amount" bigint,
	"transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "organization_actions_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "organization_action_type" CHECK ("organization_actions"."type" IN ('created','invited','accepted','declined','revoked','role','removed','left','transferred','deposit','payment','closed')),
	CONSTRAINT "organization_action_money" CHECK (("organization_actions"."type" IN ('deposit','payment') AND "organization_actions"."amount">0 AND "organization_actions"."transaction_id" IS NOT NULL AND "organization_actions"."subject_id" IS NOT NULL) OR ("organization_actions"."type" NOT IN ('deposit','payment') AND "organization_actions"."amount" IS NULL AND "organization_actions"."transaction_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "organization_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"invited_by" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organization_invitation_status" CHECK ("organization_invitations"."status" IN ('pending','accepted','declined','revoked','expired')),
	CONSTRAINT "organization_invitation_expiry" CHECK ("organization_invitations"."expires_at">"organization_invitations"."created_at")
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "organization_member_role" CHECK ("organization_memberships"."role" IN ('owner','steward','member')),
	CONSTRAINT "organization_member_status" CHECK (("organization_memberships"."status"='active' AND "organization_memberships"."ended_at" IS NULL) OR ("organization_memberships"."status" IN ('left','removed') AND "organization_memberships"."ended_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"world_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"kind" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_kind" CHECK ("organizations"."kind" IN ('company','guild','association')),
	CONSTRAINT "organization_status" CHECK ("organizations"."status" IN ('active','closed')),
	CONSTRAINT "organization_name_length" CHECK (length("organizations"."name") BETWEEN 3 AND 60)
);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_account_kind";--> statement-breakpoint
ALTER TABLE "ledger_transactions" DROP CONSTRAINT "ledger_transaction_kind";--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_actions" ADD CONSTRAINT "organization_actions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_actions" ADD CONSTRAINT "organization_actions_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_actions" ADD CONSTRAINT "organization_actions_subject_id_characters_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_actions" ADD CONSTRAINT "organization_actions_transaction_id_ledger_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_invited_by_characters_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_settlement_id_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_owner_id_characters_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_action_history" ON "organization_actions" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_pending_organization_invitation" ON "organization_invitations" USING btree ("organization_id","character_id") WHERE "organization_invitations"."status"='pending';--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_organization_membership" ON "organization_memberships" USING btree ("organization_id","character_id") WHERE "organization_memberships"."status"='active';--> statement-breakpoint
CREATE UNIQUE INDEX "organization_world_name" ON "organizations" USING btree ("world_id","name_key");--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_organization_id_unique" UNIQUE("organization_id");--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK (("ledger_accounts"."kind" = 'character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transaction_kind" CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement','organization'));