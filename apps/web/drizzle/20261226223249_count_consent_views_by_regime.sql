CREATE TABLE "consent_banner_views" (
	"day" date NOT NULL,
	"regime" varchar(10) NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "consent_banner_views_day_regime_pk" PRIMARY KEY("day","regime"),
	CONSTRAINT "consent_banner_views_chk_regime" CHECK ("consent_banner_views"."regime" IN ('opt_in', 'opt_out'))
);
--> statement-breakpoint
-- The column comes before the primary key that names it. drizzle-kit emits
-- them the other way round, and the key then fails on a column that does not
-- exist yet.
ALTER TABLE "consent_answer_counts" ADD COLUMN "regime" varchar(10) DEFAULT 'opt_in' NOT NULL;--> statement-breakpoint
ALTER TABLE "consent_answer_counts" DROP CONSTRAINT "consent_answer_counts_day_decision_pk";--> statement-breakpoint
ALTER TABLE "consent_answer_counts" ADD CONSTRAINT "consent_answer_counts_day_regime_decision_pk" PRIMARY KEY("day","regime","decision");--> statement-breakpoint
ALTER TABLE "consent_answer_counts" ADD CONSTRAINT "consent_answer_counts_chk_regime" CHECK ("consent_answer_counts"."regime" IN ('opt_in', 'opt_out'));
