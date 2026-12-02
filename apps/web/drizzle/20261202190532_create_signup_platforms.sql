CREATE TABLE "signup_platforms" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"platform" varchar(10) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
