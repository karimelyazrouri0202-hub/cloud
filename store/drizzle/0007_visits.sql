CREATE TABLE "visits" (
	"day" date NOT NULL,
	"visitor" varchar(32) NOT NULL,
	"country" varchar(2),
	"source" varchar(40) NOT NULL,
	"device" varchar(8) NOT NULL,
	"pages" integer DEFAULT 1 NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visits_day_visitor_pk" PRIMARY KEY("day","visitor")
);
