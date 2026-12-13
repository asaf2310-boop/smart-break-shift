-- Phase 28: agents can no longer read each other's email / phone.
--
-- Before: policy authenticated_read_active_agents let every signed-in agent SELECT
-- every column (email, phone, modules, auth_user_id ...) of every active agent.
--
-- Who actually needs other agents' rows from the browser:
--   * admin screens (users, shifts, schedule SMS)  -> full rows, admins only
--   * CRM owner names (src/lib/crmAgentCache.js)   -> id + display_name only
-- Everything else reads the agent's own row.
--
-- After:
--   * agent_directory(): SECURITY DEFINER, returns only id + display_name of active agents.
--   * Non-admins see only their own row (by auth_user_id, or by login email for an
--     agent whose auth_user_id is not linked yet - first login).
--   * Admins (auth_agent_is_admin(), SECURITY DEFINER so no RLS recursion) see all rows.
--
-- Client compatibility: crmAgentCache calls agent_directory and falls back to the table
-- read when the function does not exist, so the order of deploy vs. migration is free.
-- Safe to re-run.

begin;

create or replace function public.agent_directory()
returns table (id uuid, display_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id, a.display_name
  from public.agents a
  where auth.uid() is not null
    and a.active = true
    and a.deleted_at is null
  order by a.display_name;
$$;

comment on function public.agent_directory() is
  'Names of active agents for signed-in users (id + display_name only). Replaces broad SELECT on agents.';

revoke all on function public.agent_directory() from public;
revoke all on function public.agent_directory() from anon;
grant execute on function public.agent_directory() to authenticated, service_role;

-- Own row by login email (first login before auth_user_id is linked).
drop policy if exists authenticated_read_own_agent_by_email on public.agents;
create policy authenticated_read_own_agent_by_email on public.agents
  for select to authenticated
  using (
    auth_user_id is null
    and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- Replace "every signed-in user reads every active agent" with admins only.
drop policy if exists authenticated_read_active_agents on public.agents;
create policy authenticated_read_active_agents on public.agents
  for select to authenticated
  using (public.auth_agent_is_admin());

commit;

-- Verify:
--   select policyname, cmd, qual from pg_policies where tablename = 'agents';
