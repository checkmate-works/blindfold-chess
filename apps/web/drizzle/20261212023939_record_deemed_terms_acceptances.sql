-- Rows already in the table were written by a form that showed the terms and
-- asked for the tick, so they are `explicit`. The default exists only to fill
-- them; it is dropped at once, so every later insert says how it was given.
ALTER TABLE "terms_acceptances" ADD COLUMN "method" varchar(10) DEFAULT 'explicit' NOT NULL;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ALTER COLUMN "method" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_chk_method" CHECK ("terms_acceptances"."method" IN ('explicit', 'deemed'));--> statement-breakpoint
-- Every member registered before acceptances were asked for is bound by the
-- terms through their clause that using the service is agreement, with the
-- terms linked from the web and the app; record that as `deemed` for the
-- version in force when recording began (`CURRENT_TERMS_VERSION`
-- 2026-12-07), so the publishing paths' terms check lets them through. A
-- deleted account has no profile to publish from and is left out. The
-- version is written out rather than read from the code: this records what
-- was true when the migration ran.
INSERT INTO "terms_acceptances" ("user_id", "terms_version", "platform", "method")
SELECT "id", '2026-12-07', NULL, 'deemed'
FROM "profiles"
WHERE "deleted_at" IS NULL
ON CONFLICT ("user_id", "terms_version") DO NOTHING;
