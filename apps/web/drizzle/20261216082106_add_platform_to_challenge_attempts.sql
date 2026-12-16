-- Rows already in the table get `untracked`: the web action and the mobile
-- API started them through the same function, which recorded nothing about
-- where the request came from, so no row can be called `web` or the app.
--
-- The DEFAULT is kept on purpose (and is not in the Drizzle schema, so an
-- insert from the application without `platform` is a type error). This
-- migration runs during the build, and the previous deployment keeps
-- inserting rows without the column until the new one takes traffic; without
-- a DEFAULT every challenge started in that window would fail on NOT NULL.
-- Those rows are `untracked` too, which is what they are.
ALTER TABLE "challenge_attempts" ADD COLUMN "platform" varchar(20) DEFAULT 'untracked' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenge_attempts" ADD CONSTRAINT "challenge_attempts_chk_platform" CHECK ("challenge_attempts"."platform" IN ('web', 'ios', 'android', 'app_unknown', 'untracked'));
