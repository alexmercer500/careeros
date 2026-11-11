-- ============================================================================
-- Account provisioning without giving the API owner credentials.
--
-- The API runs as `careeros_app`, which cannot bypass RLS and owns nothing.
-- Creating a workspace, membership and profile for a brand-new account happens
-- before that account has any membership, so RLS would block it. Rather than
-- handing the runtime the migration role, this SECURITY DEFINER function does
-- exactly one job, and only it is granted to the app role.
-- ============================================================================

create or replace function public.provision_account(
  p_user_id uuid,
  p_email text,
  p_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  display_name text;
  existing_workspace uuid;
  new_workspace uuid;
begin
  display_name := nullif(trim(coalesce(p_name, '')), '');

  -- Serialise concurrent provisioning for the same user.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  insert into public.users (id, email, full_name)
  values (p_user_id, p_email, display_name)
  on conflict (id) do nothing;

  select m.workspace_id
    into existing_workspace
    from public.workspace_members m
   where m.user_id = p_user_id
   limit 1;

  if existing_workspace is not null then
    return existing_workspace;
  end if;

  insert into public.workspaces (name, slug, owner_id)
  values (
    coalesce(display_name || '''s workspace', 'Personal workspace'),
    'ws-' || replace(p_user_id::text, '-', ''),
    p_user_id
  )
  returning id into new_workspace;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace, p_user_id, 'owner')
  on conflict (workspace_id, user_id) do nothing;

  insert into public.career_profiles (workspace_id, user_id, full_name)
  values (new_workspace, p_user_id, display_name)
  on conflict (workspace_id, user_id) do nothing;

  return new_workspace;
end;
$$;

revoke all on function public.provision_account(uuid, text, text) from public;
grant execute on function public.provision_account(uuid, text, text) to careeros_app;
