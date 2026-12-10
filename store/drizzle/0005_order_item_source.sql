ALTER TABLE "order_items" ADD COLUMN "source" text DEFAULT 'page' NOT NULL;--> statement-breakpoint
-- Before this column, only «أضف إلى طلبك» of the order form put a second product in an order.
UPDATE "order_items" SET "source" = 'bump' WHERE "id" NOT IN (SELECT MIN("id") FROM "order_items" GROUP BY "order_id");
