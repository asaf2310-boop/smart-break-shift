-- Phase 22: prevent agents from escalating their own privileges.
-- RLS policy authenticated_update_agents lets an agent update its own row with
-- no column restriction, so an agent could set is_admin=true on itself using
-- the public anon key + its own JWT. The app never updates `agents` from the
-- browser (all writes go through /api with the service role), so we block any
-- change to privileged/identity columns unless the caller is the service role
-- or an admin agent.

create or replace function public.agents_guard_privileged_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  if public.auth_agent_is_admin() then
    return new;
  end if;
  if new.is_admin is distinct from old.is_admin
     or new.modules is distinct from old.modules
     or new.blocked is distinct from old.blocked
     or new.active is distinct from old.active
     or new.deleted_at is distinct from old.deleted_at
     or new.crm_role is distinct from old.crm_role
     or new.display_name is distinct from old.display_name
     or new.email is distinct from old.email
     or new.auth_user_id is distinct from old.auth_user_id
     or new.id is distinct from old.id
     or new.created_at is distinct from old.created_at then
    raise exception 'agents: privileged columns can only be changed by an administrator'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agents_guard_privileged_columns on public.agents;
create trigger trg_agents_guard_privileged_columns
  before update on public.agents
  for each row execute function public.agents_guard_privileged_columns();

-- Hygiene: pin search_path on this app's own trigger functions (linter 0011).
alter function public.agents_set_updated_at() set search_path = public, pg_temp;
alter function public.check_break_slot_capacity() set search_path = public, pg_temp;
alter function public.check_break_agent_not_duplicate() set search_path = public, pg_temp;
