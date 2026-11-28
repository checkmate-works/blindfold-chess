CREATE TABLE "featured_memory_positions" (
	"position_id" uuid PRIMARY KEY NOT NULL,
	"featured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "featured_memory_positions" ADD CONSTRAINT "featured_memory_positions_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;