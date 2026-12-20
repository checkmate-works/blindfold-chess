DROP TABLE "report_notification_batches" CASCADE;--> statement-breakpoint
ALTER TABLE "content_reports" DROP COLUMN "notified_at";--> statement-breakpoint
ALTER TABLE "content_reports" DROP COLUMN "reminded_at";