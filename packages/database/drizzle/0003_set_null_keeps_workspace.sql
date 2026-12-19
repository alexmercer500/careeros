-- Deleting a referenced row must clear only the link.
--
-- A plain ON DELETE SET NULL on a composite key nulls every key column,
-- including workspace_id, which is NOT NULL, so the delete failed. PostgreSQL 15+
-- accepts a column list. Drizzle cannot express it, so this migration owns it.

alter table public.achievements
  drop constraint achievements_experience_fk,
  add constraint achievements_experience_fk
    foreign key (experience_id, workspace_id)
    references public.experiences (id, workspace_id)
    on delete set null (experience_id);
--> statement-breakpoint

alter table public.achievements
  drop constraint achievements_project_fk,
  add constraint achievements_project_fk
    foreign key (project_id, workspace_id)
    references public.projects (id, workspace_id)
    on delete set null (project_id);
--> statement-breakpoint

alter table public.applications
  drop constraint applications_position_fk,
  add constraint applications_position_fk
    foreign key (career_position_id, workspace_id)
    references public.career_positions (id, workspace_id)
    on delete set null (career_position_id);
--> statement-breakpoint

alter table public.document_versions
  drop constraint document_versions_source_fk,
  add constraint document_versions_source_fk
    foreign key (source_version_id, workspace_id)
    references public.document_versions (id, workspace_id)
    on delete set null (source_version_id);
--> statement-breakpoint

alter table public.document_versions
  drop constraint document_versions_job_fk,
  add constraint document_versions_job_fk
    foreign key (job_id, workspace_id)
    references public.jobs (id, workspace_id)
    on delete set null (job_id);
--> statement-breakpoint

alter table public.email_events
  drop constraint email_events_app_fk,
  add constraint email_events_app_fk
    foreign key (application_id, workspace_id)
    references public.applications (id, workspace_id)
    on delete set null (application_id);
--> statement-breakpoint

alter table public.jobs
  drop constraint jobs_duplicate_fk,
  add constraint jobs_duplicate_fk
    foreign key (duplicate_of_job_id, workspace_id)
    references public.jobs (id, workspace_id)
    on delete set null (duplicate_of_job_id);
--> statement-breakpoint

alter table public.match_assessments
  drop constraint match_assessments_position_fk,
  add constraint match_assessments_position_fk
    foreign key (career_position_id, workspace_id)
    references public.career_positions (id, workspace_id)
    on delete set null (career_position_id);
--> statement-breakpoint

alter table public.projects
  drop constraint projects_experience_fk,
  add constraint projects_experience_fk
    foreign key (experience_id, workspace_id)
    references public.experiences (id, workspace_id)
    on delete set null (experience_id);
