CREATE TABLE "consent_answer_counts" (
	"day" date NOT NULL,
	"decision" varchar(10) NOT NULL,
	"answers" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "consent_answer_counts_day_decision_pk" PRIMARY KEY("day","decision"),
	CONSTRAINT "consent_answer_counts_chk_decision" CHECK ("consent_answer_counts"."decision" IN ('granted', 'denied'))
);
