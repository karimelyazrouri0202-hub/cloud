CREATE TABLE "pixels" (
	"id" serial PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"pixel_id" text NOT NULL,
	"name" text,
	"conversion_label" text,
	"access_token" text,
	"test_event_code" text,
	"countries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"server_sent_at" timestamp with time zone,
	"server_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "pixels_platform_id_idx" ON "pixels" USING btree ("platform","pixel_id");