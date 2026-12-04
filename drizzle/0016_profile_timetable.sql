CREATE TABLE "personal_timetable" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"weekday" integer NOT NULL,
	"from_time" text NOT NULL,
	"to_time" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"memo" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_timetable_weekday_check" CHECK ("personal_timetable"."weekday" between 1 and 5),
	CONSTRAINT "personal_timetable_dates_check" CHECK ("personal_timetable"."start_date" <= "personal_timetable"."end_date"),
	CONSTRAINT "personal_timetable_times_check" CHECK ("personal_timetable"."from_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "personal_timetable"."to_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "personal_timetable"."from_time" < "personal_timetable"."to_time"),
	CONSTRAINT "personal_timetable_title_check" CHECK (char_length(trim("personal_timetable"."title")) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "personal_timetable" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bio" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_tone" text DEFAULT 'lavender' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deactivated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "personal_timetable" ADD CONSTRAINT "personal_timetable_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_timetable_owner_idx" ON "personal_timetable" USING btree ("owner_id","start_date","end_date");