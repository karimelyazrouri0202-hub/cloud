ALTER TABLE "integrations" ADD COLUMN IF NOT EXISTS "status_url" text;--> statement-breakpoint
ALTER TABLE "integrations" ADD COLUMN IF NOT EXISTS "status_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "integrations" ADD COLUMN IF NOT EXISTS "status_last" jsonb;
