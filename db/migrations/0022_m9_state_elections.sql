CREATE TABLE "office_holders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"office_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"term_ends_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "office_holders_election_id_unique" UNIQUE("election_id"),
	CONSTRAINT "mandate_times" CHECK ("office_holders"."term_ends_at">"office_holders"."started_at" AND ("office_holders"."ended_at" IS NULL OR "office_holders"."ended_at">="office_holders"."started_at"))
);
--> statement-breakpoint
CREATE TABLE "state_candidates" (
	"election_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"priority" text NOT NULL,
	"manifesto" text NOT NULL,
	"nominated_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "state_candidates_election_id_character_id_pk" PRIMARY KEY("election_id","character_id"),
	CONSTRAINT "candidate_platform" CHECK ("state_candidates"."priority" IN ('infrastructure','low-tax','balanced') AND length("state_candidates"."manifesto") BETWEEN 12 AND 400 AND ("state_candidates"."withdrawn_at" IS NULL OR "state_candidates"."withdrawn_at">="state_candidates"."nominated_at"))
);
--> statement-breakpoint
CREATE TABLE "state_cash_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"transaction_id" uuid NOT NULL,
	"council_id" uuid,
	"mandate_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "state_cash_movements_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "state_cash_definition" CHECK ("state_cash_movements"."amount">0 AND (("state_cash_movements"."kind"='contribution' AND "state_cash_movements"."council_id" IS NULL AND "state_cash_movements"."mandate_id" IS NULL) OR ("state_cash_movements"."kind"='grant' AND "state_cash_movements"."council_id" IS NOT NULL AND "state_cash_movements"."mandate_id" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "state_elections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"office_id" uuid NOT NULL,
	"initiator_id" uuid NOT NULL,
	"status" text DEFAULT 'nominating' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"nomination_ends_at" timestamp with time zone NOT NULL,
	"voting_ends_at" timestamp with time zone NOT NULL,
	"eligible_count" integer NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"finished_at" timestamp with time zone,
	"finished_in_xid" bigint,
	"winner_id" uuid,
	"result" text,
	"created_in_xid" bigint DEFAULT txid_current() NOT NULL,
	CONSTRAINT "state_election_times" CHECK ("state_elections"."nomination_ends_at">"state_elections"."started_at" AND "state_elections"."voting_ends_at">"state_elections"."nomination_ends_at" AND "state_elections"."next_attempt_at">="state_elections"."nomination_ends_at"),
	CONSTRAINT "state_election_status" CHECK ("state_elections"."eligible_count">0 AND "state_elections"."attempts" BETWEEN 0 AND 5 AND (("state_elections"."status" IN ('nominating','voting') AND "state_elections"."finished_at" IS NULL AND "state_elections"."finished_in_xid" IS NULL AND "state_elections"."winner_id" IS NULL) OR ("state_elections"."status" IN ('resolved','void','failed') AND "state_elections"."finished_at" IS NOT NULL AND "state_elections"."finished_at">="state_elections"."nomination_ends_at" AND "state_elections"."finished_in_xid" IS NOT NULL AND (("state_elections"."status"='resolved' AND "state_elections"."winner_id" IS NOT NULL AND "state_elections"."finished_at">="state_elections"."voting_ends_at") OR ("state_elections"."status"<>'resolved' AND "state_elections"."winner_id" IS NULL)))))
);
--> statement-breakpoint
CREATE TABLE "state_electors" (
	"election_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"player_id" uuid,
	CONSTRAINT "state_electors_election_id_character_id_pk" PRIMARY KEY("election_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "state_offices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state_id" uuid NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "state_offices_state_id_unique" UNIQUE("state_id")
);
--> statement-breakpoint
CREATE TABLE "state_votes" (
	"election_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"cast_at" timestamp with time zone NOT NULL,
	CONSTRAINT "state_votes_election_id_character_id_pk" PRIMARY KEY("election_id","character_id")
);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT "ledger_account_kind";--> statement-breakpoint
ALTER TABLE "ledger_transactions" DROP CONSTRAINT "ledger_transaction_kind";--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD COLUMN "state_id" uuid;--> statement-breakpoint
ALTER TABLE "office_holders" ADD CONSTRAINT "office_holders_office_id_state_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "public"."state_offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_holders" ADD CONSTRAINT "office_holders_election_id_state_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."state_elections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "office_holders" ADD CONSTRAINT "office_holders_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_candidates" ADD CONSTRAINT "state_candidates_election_id_character_id_state_electors_election_id_character_id_fk" FOREIGN KEY ("election_id","character_id") REFERENCES "public"."state_electors"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_cash_movements" ADD CONSTRAINT "state_cash_movements_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_cash_movements" ADD CONSTRAINT "state_cash_movements_actor_id_characters_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_cash_movements" ADD CONSTRAINT "state_cash_movements_transaction_id_ledger_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_cash_movements" ADD CONSTRAINT "state_cash_movements_council_id_local_councils_id_fk" FOREIGN KEY ("council_id") REFERENCES "public"."local_councils"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_cash_movements" ADD CONSTRAINT "state_cash_movements_mandate_id_office_holders_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."office_holders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_elections" ADD CONSTRAINT "state_elections_office_id_state_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "public"."state_offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_elections" ADD CONSTRAINT "state_elections_initiator_id_characters_id_fk" FOREIGN KEY ("initiator_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_elections" ADD CONSTRAINT "state_elections_winner_id_characters_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_electors" ADD CONSTRAINT "state_electors_election_id_state_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."state_elections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_electors" ADD CONSTRAINT "state_electors_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_electors" ADD CONSTRAINT "state_electors_player_id_player_profiles_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_offices" ADD CONSTRAINT "state_offices_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_votes" ADD CONSTRAINT "state_votes_election_id_character_id_state_electors_election_id_character_id_fk" FOREIGN KEY ("election_id","character_id") REFERENCES "public"."state_electors"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "state_votes" ADD CONSTRAINT "state_votes_election_id_candidate_id_state_candidates_election_id_character_id_fk" FOREIGN KEY ("election_id","candidate_id") REFERENCES "public"."state_candidates"("election_id","character_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_current_state_office_holder" ON "office_holders" USING btree ("office_id") WHERE "office_holders"."ended_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_state_election" ON "state_elections" USING btree ("office_id") WHERE "state_elections"."status" IN ('nominating','voting');--> statement-breakpoint
CREATE INDEX "election_due" ON "state_elections" USING btree ("next_attempt_at") WHERE "state_elections"."status" IN ('nominating','voting');--> statement-breakpoint
CREATE UNIQUE INDEX "one_account_per_state_election" ON "state_electors" USING btree ("election_id","player_id") WHERE "state_electors"."player_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_state_id_unique" UNIQUE("state_id");--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_account_kind" CHECK ((((("ledger_accounts"."kind"='character' AND "ledger_accounts"."character_id" IS NOT NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind" IN ('issuance','procurement') AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL) OR ("ledger_accounts"."kind"='organization' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NOT NULL)) AND "ledger_accounts"."council_id" IS NULL) OR ("ledger_accounts"."kind"='civic' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NOT NULL)) AND "ledger_accounts"."state_id" IS NULL OR ("ledger_accounts"."kind"='state' AND "ledger_accounts"."character_id" IS NULL AND "ledger_accounts"."organization_id" IS NULL AND "ledger_accounts"."council_id" IS NULL AND "ledger_accounts"."state_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transaction_kind" CHECK ("ledger_transactions"."kind" IN ('transfer','trade','issuance','procurement','organization','civic','state'));