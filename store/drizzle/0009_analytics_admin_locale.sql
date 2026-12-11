ALTER TABLE "admins" ADD COLUMN "locale" varchar(8) DEFAULT 'ar' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "traffic_source" varchar(40);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "device" varchar(8);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "landing_page" varchar(200);--> statement-breakpoint
ALTER TABLE "product_views" ADD COLUMN "last_seen" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "landing" varchar(200);--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "last_seen" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "visits" SET "last_seen" = "first_seen";--> statement-breakpoint
UPDATE "product_views" SET "last_seen" = "first_seen";