CREATE TABLE "report_resolution_claims" (
	"target_key" text PRIMARY KEY NOT NULL,
	"token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "report_resolution_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "report_resolution_claims" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.report_resolution_claims FROM authenticated, anon;
