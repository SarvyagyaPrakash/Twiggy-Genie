CREATE TABLE "table_rate_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"bucket_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "table_rate_events_action_check" CHECK ("table_rate_events"."action" IN ('join', 'add'))
);
--> statement-breakpoint
CREATE INDEX "table_rate_events_lookup_idx" ON "table_rate_events" USING btree ("action","bucket_key","created_at");