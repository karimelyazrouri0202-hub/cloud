CREATE TABLE "product_costs" (
	"product_id" integer NOT NULL,
	"market_id" integer NOT NULL,
	"cost" integer NOT NULL,
	CONSTRAINT "product_costs_product_id_market_id_pk" PRIMARY KEY("product_id","market_id")
);
--> statement-breakpoint
ALTER TABLE "product_costs" ADD CONSTRAINT "product_costs_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_costs" ADD CONSTRAINT "product_costs_market_id_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."markets"("id") ON DELETE cascade ON UPDATE no action;