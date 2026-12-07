DROP TABLE "ad_creative_translations" CASCADE;--> statement-breakpoint
DROP TABLE "ad_creatives" CASCADE;--> statement-breakpoint
DROP TABLE "user_grants" CASCADE;--> statement-breakpoint
-- `benefit_grant` notifications announced rows of `user_grants`, which no
-- longer exists, and the app no longer renders that notification type.
DELETE FROM "notifications" WHERE "type" = 'benefit_grant';--> statement-breakpoint
DELETE FROM "notification_mutes" WHERE "type" = 'benefit_grant';
