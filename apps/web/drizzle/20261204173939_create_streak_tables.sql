CREATE TABLE "user_activity_days" (
	"user_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"time_zone" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_activity_days_user_id_local_date_pk" PRIMARY KEY("user_id","local_date")
);
--> statement-breakpoint
CREATE TABLE "user_streak_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_enabled" boolean DEFAULT true NOT NULL,
	"reminder_enabled" boolean DEFAULT false NOT NULL,
	"reminder_local_time" time,
	"time_zone" varchar(64),
	"last_reminded_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "streak_preferences_chk_reminder_complete" CHECK (NOT "user_streak_preferences"."reminder_enabled" OR ("user_streak_preferences"."reminder_local_time" IS NOT NULL AND "user_streak_preferences"."time_zone" IS NOT NULL)),
	CONSTRAINT "streak_preferences_chk_reminder_step" CHECK ("user_streak_preferences"."reminder_local_time" IS NULL OR (EXTRACT(MINUTE FROM "user_streak_preferences"."reminder_local_time")::int % 15 = 0 AND EXTRACT(SECOND FROM "user_streak_preferences"."reminder_local_time") = 0))
);
--> statement-breakpoint
CREATE TABLE "push_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" varchar(10) NOT NULL,
	"expo_push_token" varchar(255) NOT NULL,
	"locale" varchar(10) NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_tokens_expo_push_token_unique" UNIQUE("expo_push_token"),
	CONSTRAINT "push_tokens_chk_platform" CHECK ("push_tokens"."platform" IN ('ios', 'android'))
);
--> statement-breakpoint
CREATE INDEX "idx_user_streak_preferences_reminder" ON "user_streak_preferences" USING btree ("user_id") WHERE "user_streak_preferences"."reminder_enabled";--> statement-breakpoint
CREATE INDEX "idx_push_tokens_user" ON "push_tokens" USING btree ("user_id");
--> statement-breakpoint
-- These tables must be private at the commit that creates them, even if the
-- later Supabase setup fails. This migration has not shipped yet. The custom
-- Supabase SQL repeats these protections for existing development databases.
ALTER TABLE "user_activity_days" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_streak_preferences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "push_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "user_activity_days", "user_streak_preferences", "push_tokens" FROM PUBLIC;
--> statement-breakpoint
-- Plain PostgreSQL installations need not have the Supabase client roles.
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format(
      'REVOKE ALL ON TABLE user_activity_days, user_streak_preferences, push_tokens FROM %I',
      client_role
    );
  END LOOP;
END $$;
