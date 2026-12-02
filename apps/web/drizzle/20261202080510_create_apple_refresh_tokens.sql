CREATE TABLE "apple_refresh_tokens" (
	"user_id" uuid NOT NULL,
	"apple_sub" varchar(255) NOT NULL,
	"client_id" varchar(255) NOT NULL,
	"refresh_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apple_refresh_tokens_user_id_apple_sub_client_id_pk" PRIMARY KEY("user_id","apple_sub","client_id")
);
