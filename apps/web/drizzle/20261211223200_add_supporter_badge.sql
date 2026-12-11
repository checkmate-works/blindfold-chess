ALTER TABLE "profiles" ADD COLUMN "supporter_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "supporter_badge_shape" varchar(16);--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "supporter_badge_color" varchar(16);--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_chk_supporter_badge" CHECK (("profiles"."supporter_badge_shape" IS NULL) = ("profiles"."supporter_badge_color" IS NULL));--> statement-breakpoint
-- Members who already support monthly become eligible for a badge from the
-- date of their first subscription. One-time payments made before this
-- column existed were never recorded, so those supporters are filled in
-- from Stripe separately.
UPDATE "profiles" AS p
SET "supporter_since" = s.first_supported
FROM (
  SELECT "user_id", min("created_at") AS first_supported
  FROM "subscriptions"
  WHERE "status" NOT IN ('incomplete', 'incomplete_expired')
  GROUP BY "user_id"
) AS s
WHERE p."id" = s."user_id";
