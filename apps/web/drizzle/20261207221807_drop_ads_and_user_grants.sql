-- This migration once existed under an earlier timestamp (20261203223745).
-- IF EXISTS lets it pass on a development database that already applied
-- that version and so has none of these tables. On a database that never
-- ran it, the result is the same as a plain DROP TABLE.
DROP TABLE IF EXISTS "ad_creative_translations" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "ad_creatives" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "user_grants" CASCADE;--> statement-breakpoint
-- `benefit_grant` notifications announced rows of `user_grants`, which no
-- longer exists, and the app no longer renders that notification type.
DELETE FROM "notifications" WHERE "type" = 'benefit_grant';--> statement-breakpoint
DELETE FROM "notification_mutes" WHERE "type" = 'benefit_grant';
