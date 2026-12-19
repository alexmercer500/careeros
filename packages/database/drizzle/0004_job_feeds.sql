CREATE TYPE "public"."job_feed_provider" AS ENUM('greenhouse', 'lever', 'ashby', 'smartrecruiters');--> statement-breakpoint
ALTER TYPE "public"."job_source" ADD VALUE 'ashby' BEFORE 'manual';--> statement-breakpoint
ALTER TYPE "public"."job_source" ADD VALUE 'smartrecruiters' BEFORE 'manual';--> statement-breakpoint
CREATE TABLE "job_feeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" "job_feed_provider" NOT NULL,
	"board_token" text NOT NULL,
	"company_name" text NOT NULL,
	"sync_requested_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_feeds_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "feed_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "skill_tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_feeds" ADD CONSTRAINT "job_feeds_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_feeds" ADD CONSTRAINT "job_feeds_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_feeds_board_key" ON "job_feeds" USING btree ("workspace_id","provider",lower("board_token"));--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_feed_fk" FOREIGN KEY ("feed_id","workspace_id") REFERENCES "public"."job_feeds"("id","workspace_id") ON DELETE set null ("feed_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_feed_idx" ON "jobs" USING btree ("feed_id");--> statement-breakpoint
CREATE INDEX "jobs_dedupe_idx" ON "jobs" USING btree ("workspace_id","dedupe_key");--> statement-breakpoint
-- Tenant isolation, matching the standard policies in 0001.
alter table public.job_feeds enable row level security;--> statement-breakpoint
create policy job_feeds_select_member on public.job_feeds for select to careeros_authenticated
  using (public.is_workspace_member(workspace_id));--> statement-breakpoint
create policy job_feeds_insert_member on public.job_feeds for insert to careeros_authenticated
  with check (public.is_workspace_member(workspace_id));--> statement-breakpoint
create policy job_feeds_update_member on public.job_feeds for update to careeros_authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));--> statement-breakpoint
create policy job_feeds_delete_member on public.job_feeds for delete to careeros_authenticated
  using (public.is_workspace_member(workspace_id));--> statement-breakpoint
grant select, insert, update, delete on public.job_feeds to careeros_authenticated;--> statement-breakpoint
create trigger job_feeds_updated_at before update on public.job_feeds
  for each row execute function public.set_updated_at();
