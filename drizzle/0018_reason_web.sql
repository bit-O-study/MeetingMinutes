CREATE TABLE "reason_criteria" (
	"id" uuid PRIMARY KEY NOT NULL,
	"node_id" uuid NOT NULL,
	"body" text NOT NULL,
	"met_at" timestamp with time zone,
	"met_by" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reason_criteria_body_check" CHECK (char_length(trim("reason_criteria"."body")) BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE "reason_criteria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reason_features" (
	"node_id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"page" text DEFAULT '' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"scope_in" text DEFAULT '' NOT NULL,
	"scope_out" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reason_features_text_check" CHECK (char_length(trim("reason_features"."title")) BETWEEN 1 AND 80 AND char_length("reason_features"."page") <= 60 AND char_length("reason_features"."scope_in") <= 2000 AND char_length("reason_features"."scope_out") <= 2000),
	CONSTRAINT "reason_features_enum_check" CHECK ("reason_features"."priority" IN ('low','normal','high') AND "reason_features"."status" IN ('draft','tidied'))
);
--> statement-breakpoint
ALTER TABLE "reason_features" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reason_nodes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"x" real DEFAULT 0 NOT NULL,
	"y" real DEFAULT 0 NOT NULL,
	"w" real DEFAULT 220 NOT NULL,
	"h" real,
	"rejected_at" timestamp with time zone,
	"rejected_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "reason_nodes_kind_check" CHECK ("reason_nodes"."kind" IN ('goal','major','minor','conclusion','objection')),
	CONSTRAINT "reason_nodes_body_check" CHECK (char_length(trim("reason_nodes"."body")) BETWEEN 1 AND 300),
	CONSTRAINT "reason_nodes_size_check" CHECK ("reason_nodes"."w" BETWEEN 120 AND 900 AND ("reason_nodes"."h" IS NULL OR "reason_nodes"."h" BETWEEN 40 AND 900))
);
--> statement-breakpoint
ALTER TABLE "reason_nodes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reason_objections" (
	"objection_id" uuid PRIMARY KEY NOT NULL,
	"target_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reason_objections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reason_sources" (
	"node_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reason_sources_node_id_kind_target_id_pk" PRIMARY KEY("node_id","kind","target_id"),
	CONSTRAINT "reason_sources_kind_check" CHECK ("reason_sources"."kind" IN ('note','issue','message'))
);
--> statement-breakpoint
ALTER TABLE "reason_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reason_syllogisms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"major_id" uuid NOT NULL,
	"minor_id" uuid NOT NULL,
	"conclusion_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reason_syllogisms_distinct_check" CHECK ("reason_syllogisms"."major_id" <> "reason_syllogisms"."minor_id" AND "reason_syllogisms"."conclusion_id" <> "reason_syllogisms"."major_id" AND "reason_syllogisms"."conclusion_id" <> "reason_syllogisms"."minor_id")
);
--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "conclusion_id" uuid;--> statement-breakpoint
ALTER TABLE "reason_criteria" ADD CONSTRAINT "reason_criteria_node_id_reason_features_node_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."reason_features"("node_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_criteria" ADD CONSTRAINT "reason_criteria_met_by_users_id_fk" FOREIGN KEY ("met_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_features" ADD CONSTRAINT "reason_features_node_id_reason_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_nodes" ADD CONSTRAINT "reason_nodes_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_nodes" ADD CONSTRAINT "reason_nodes_rejected_by_users_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_nodes" ADD CONSTRAINT "reason_nodes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_objections" ADD CONSTRAINT "reason_objections_objection_id_reason_nodes_id_fk" FOREIGN KEY ("objection_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_objections" ADD CONSTRAINT "reason_objections_target_id_reason_nodes_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_sources" ADD CONSTRAINT "reason_sources_node_id_reason_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_sources" ADD CONSTRAINT "reason_sources_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ADD CONSTRAINT "reason_syllogisms_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ADD CONSTRAINT "reason_syllogisms_major_id_reason_nodes_id_fk" FOREIGN KEY ("major_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ADD CONSTRAINT "reason_syllogisms_minor_id_reason_nodes_id_fk" FOREIGN KEY ("minor_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ADD CONSTRAINT "reason_syllogisms_conclusion_id_reason_nodes_id_fk" FOREIGN KEY ("conclusion_id") REFERENCES "public"."reason_nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reason_syllogisms" ADD CONSTRAINT "reason_syllogisms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reason_criteria_node_idx" ON "reason_criteria" USING btree ("node_id","sort_order");--> statement-breakpoint
CREATE INDEX "reason_nodes_space_idx" ON "reason_nodes" USING btree ("space_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "reason_nodes_one_goal_idx" ON "reason_nodes" USING btree ("space_id") WHERE "reason_nodes"."kind" = 'goal';--> statement-breakpoint
CREATE INDEX "reason_objections_target_idx" ON "reason_objections" USING btree ("target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reason_syllogisms_triple_idx" ON "reason_syllogisms" USING btree ("major_id","minor_id","conclusion_id");--> statement-breakpoint
CREATE INDEX "reason_syllogisms_space_idx" ON "reason_syllogisms" USING btree ("space_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_conclusion_id_reason_nodes_id_fk" FOREIGN KEY ("conclusion_id") REFERENCES "public"."reason_nodes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_conclusion_idx" ON "issues" USING btree ("conclusion_id");