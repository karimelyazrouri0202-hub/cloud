-- Orders placed before 0010 from a counted visit (they have its landing page): one key per browser and day (the IP and
-- browser of the order, as a visit counts them), so a visitor who ordered twice counts once in the conversion rate.
UPDATE "orders" SET "visitor" = md5(to_char("created_at", 'YYYY-MM-DD') || '|' || coalesce("ip", '') || '|' || coalesce("user_agent", ''))
WHERE "landing_page" IS NOT NULL AND ("visitor" IS NULL OR "visitor" LIKE 'order-%');
