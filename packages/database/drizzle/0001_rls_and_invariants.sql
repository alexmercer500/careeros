-- ============================================================================
-- RLS, invariants, triggers and grants for the local-first schema.
--
-- Policies target `careeros_authenticated`, the NOLOGIN role assumed inside
-- tenant transactions. The runtime login `careeros_app` has no direct table
-- privileges, so it must SET ROLE — which `withTenantTx` does.
--
-- Supabase's `auth.uid()` is replaced by `current_user_id()`, which reads the
-- request claim set by the API for the current transaction.
-- ============================================================================

-- ------------------------------------------------------------ identity source
create or replace function public.current_user_id()
returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select ((nullif(current_setting('request.jwt.claims', true), ''))::jsonb ->> 'sub')::uuid
$$;

create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = public.current_user_id()
  )
$$;

create or replace function public.workspace_role_of(ws uuid)
returns public.workspace_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = ws
    and m.user_id = public.current_user_id()
  limit 1
$$;

-- ------------------------------------------------------------------- triggers
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.forbid_update()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Table %.% is append-only; updates are not permitted',
    tg_table_schema, tg_table_name using errcode = '42501';
end;
$$;

create or replace function public.prevent_submitted_version_mutation()
returns trigger
language plpgsql
as $$
begin
  -- Privileged maintenance (workspace/account deletion) may remove rows when
  -- the caller explicitly opts in inside its own transaction.
  if coalesce(current_setting('careeros.privileged_maintenance', true), 'off') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if exists (
    select 1 from public.application_documents ad
    where ad.document_version_id = old.id and ad.is_submitted
  ) then
    raise exception 'Document version % has been submitted and is immutable', old.id
      using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- documents.current_version_id is intentionally not modelled in Drizzle to
-- avoid a circular declaration; add the constraint once both tables exist.
alter table public.documents
  add constraint documents_current_version_fk
  foreign key (current_version_id)
  references public.document_versions (id)
  on delete set null;

-- ------------------------------------------------------------- updated_at
do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'workspaces', 'career_profiles', 'experiences', 'projects', 'skills',
    'educations', 'certifications', 'achievements', 'career_positions',
    'job_preferences', 'jobs', 'document_templates', 'documents', 'applications',
    'application_answers', 'reminders', 'integrations', 'integration_tokens'
  ] loop
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.set_updated_at()',
      t || '_updated_at', t
    );
  end loop;
end
$$;

-- ------------------------------------------------------- append-only guards
do $$
declare
  t text;
begin
  foreach t in array array['match_assessments', 'application_events', 'audit_logs'] loop
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.forbid_update()',
      t || '_immutable', t
    );
  end loop;
end
$$;

create trigger document_versions_submitted_immutable
  before update or delete on public.document_versions
  for each row execute function public.prevent_submitted_version_mutation();

-- ============================================================================
-- Row level security
-- ============================================================================

do $$
declare
  t text;
  standard_tables text[] := array[
    'career_profiles', 'experiences', 'projects', 'skills', 'educations',
    'certifications', 'achievements', 'career_positions',
    'career_position_skills', 'career_position_projects',
    'career_position_achievements', 'job_preferences', 'jobs',
    'job_requirements', 'documents', 'document_versions', 'document_claims',
    'applications', 'application_documents', 'application_answers', 'reminders',
    'integrations', 'email_events', 'automation_runs', 'ai_runs'
  ];
  append_only text[] := array['match_assessments', 'application_events'];
  no_delete text[] := array['approvals', 'submission_attempts'];
begin
  foreach t in array standard_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to careeros_authenticated
         using (public.is_workspace_member(workspace_id))', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for insert to careeros_authenticated
         with check (public.is_workspace_member(workspace_id))', t || '_insert_member', t);
    execute format(
      'create policy %I on public.%I for update to careeros_authenticated
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t || '_update_member', t);
    execute format(
      'create policy %I on public.%I for delete to careeros_authenticated
         using (public.is_workspace_member(workspace_id))', t || '_delete_member', t);
  end loop;

  foreach t in array append_only loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to careeros_authenticated
         using (public.is_workspace_member(workspace_id))', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for insert to careeros_authenticated
         with check (public.is_workspace_member(workspace_id))', t || '_insert_member', t);
  end loop;

  foreach t in array no_delete loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to careeros_authenticated
         using (public.is_workspace_member(workspace_id))', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for insert to careeros_authenticated
         with check (public.is_workspace_member(workspace_id))', t || '_insert_member', t);
    execute format(
      'create policy %I on public.%I for update to careeros_authenticated
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t || '_update_member', t);
  end loop;
end
$$;

-- users: a session may only read and update its own row.
alter table public.users enable row level security;

create policy users_select_self on public.users
  for select to careeros_authenticated
  using (id = public.current_user_id());

create policy users_update_self on public.users
  for update to careeros_authenticated
  using (id = public.current_user_id())
  with check (id = public.current_user_id());

-- workspaces: members read; owner/admin update.
alter table public.workspaces enable row level security;

create policy workspaces_select_member on public.workspaces
  for select to careeros_authenticated
  using (public.is_workspace_member(id));

create policy workspaces_update_admin on public.workspaces
  for update to careeros_authenticated
  using (public.workspace_role_of(id) in ('owner', 'admin'))
  with check (public.workspace_role_of(id) in ('owner', 'admin'));

-- workspace_members: own membership or same workspace; writes for owner/admin.
alter table public.workspace_members enable row level security;

create policy workspace_members_select on public.workspace_members
  for select to careeros_authenticated
  using (user_id = public.current_user_id() or public.is_workspace_member(workspace_id));

create policy workspace_members_insert_admin on public.workspace_members
  for insert to careeros_authenticated
  with check (public.workspace_role_of(workspace_id) in ('owner', 'admin'));

create policy workspace_members_update_admin on public.workspace_members
  for update to careeros_authenticated
  using (public.workspace_role_of(workspace_id) in ('owner', 'admin'))
  with check (public.workspace_role_of(workspace_id) in ('owner', 'admin'));

create policy workspace_members_delete_admin on public.workspace_members
  for delete to careeros_authenticated
  using (public.workspace_role_of(workspace_id) in ('owner', 'admin'));

-- document_templates: system templates are readable by everyone authenticated;
-- workspace templates follow normal tenant rules and can never be marked system.
alter table public.document_templates enable row level security;

create policy document_templates_select on public.document_templates
  for select to careeros_authenticated
  using (is_system or public.is_workspace_member(workspace_id));

create policy document_templates_insert on public.document_templates
  for insert to careeros_authenticated
  with check (not is_system and workspace_id is not null and public.is_workspace_member(workspace_id));

create policy document_templates_update on public.document_templates
  for update to careeros_authenticated
  using (not is_system and workspace_id is not null and public.is_workspace_member(workspace_id))
  with check (not is_system and workspace_id is not null and public.is_workspace_member(workspace_id));

create policy document_templates_delete on public.document_templates
  for delete to careeros_authenticated
  using (not is_system and workspace_id is not null and public.is_workspace_member(workspace_id));

-- audit_logs: members may read their workspace and append self-attributed rows;
-- nothing may be updated or deleted.
alter table public.audit_logs enable row level security;

create policy audit_logs_select on public.audit_logs
  for select to careeros_authenticated
  using (workspace_id is not null and public.is_workspace_member(workspace_id));

create policy audit_logs_insert on public.audit_logs
  for insert to careeros_authenticated
  with check (
    workspace_id is not null
    and public.is_workspace_member(workspace_id)
    and (actor_user_id is null or actor_user_id = public.current_user_id())
  );

-- integration_tokens: secrets. No policy at all means no access for the policy
-- role; only the migration/owner role can read them.
alter table public.integration_tokens enable row level security;

-- ============================================================================
-- Grants
-- ============================================================================

grant usage on schema public to careeros_authenticated, careeros_app;

grant select, insert, update, delete
  on all tables in schema public
  to careeros_authenticated;

-- Secrets stay out of the policy role entirely.
revoke all on public.integration_tokens from careeros_authenticated;

-- Better Auth runs as the runtime role and writes only the auth schema.
grant usage on schema auth to careeros_app;
grant select, insert, update, delete on all tables in schema auth to careeros_app;

-- Helper functions are invoked by policies and triggers, not directly by users.
revoke all on function public.current_user_id() from public;
revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.workspace_role_of(uuid) from public;

grant execute on function public.current_user_id() to careeros_authenticated, careeros_app;
grant execute on function public.is_workspace_member(uuid) to careeros_authenticated, careeros_app;
grant execute on function public.workspace_role_of(uuid) to careeros_authenticated, careeros_app;
grant execute on function public.set_updated_at() to careeros_authenticated;
grant execute on function public.forbid_update() to careeros_authenticated;
grant execute on function public.prevent_submitted_version_mutation() to careeros_authenticated;
