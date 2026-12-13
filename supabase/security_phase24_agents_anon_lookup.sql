-- Phase 24: remove anonymous read access to public.agents.
--
-- Before: policy anon_read_active_agents_login (+ the column grant from phase 0a/1)
-- let anyone holding the public anon key SELECT email, phone, modules, auth_user_id …
-- of every active agent.
--
-- Why the browser read agents before login: after a failed signInWithPassword the
-- login screen checked needs_password_setup to suggest «כניסה ראשונה». Every other
-- pre-login need (password reset / first-login SMS) now goes through /api/agent-auth
-- (service role, server side). Post-login reads use the authenticated_* policies.
--
-- After: a narrowly scoped SECURITY DEFINER RPC answers only that one question and
-- returns a single boolean (false for unknown / inactive / blocked emails), never any
-- other column. The anon policy and anon table grant are removed.
--
-- Client compatibility: src/lib/agentAuth.js calls agent_login_hint and falls back to
-- the legacy table read only when the RPC does not exist yet, so the app works both
-- before and after this migration. Safe to re-run.
--
-- NOTE: do not re-run security_phase0a_immediate.sql / security_phase1_auth.sql after
-- this file — they re-create the anon grant/policy.

begin;

-- ── 1. Minimal pre-login lookup ────────────────────────────────────────────
create or replace function public.agent_login_hint(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select a.needs_password_setup = true
      from public.agents a
      where p_email is not null
        and length(p_email) between 3 and 320
        and lower(a.email) = lower(trim(p_email))
        and a.active = true
        and coalesce(a.blocked, false) = false
        and a.deleted_at is null
      order by a.created_at asc
      limit 1
    ),
    false
  );
$$;

comment on function public.agent_login_hint(text) is
  'Pre-login hint for the agent login screen: true only when the email belongs to an active, unblocked agent that still needs to set a password. Returns no other data.';

revoke all on function public.agent_login_hint(text) from public;
grant execute on function public.agent_login_hint(text) to anon, authenticated, service_role;

-- ── 2. Drop anonymous read access to agents ────────────────────────────────
drop policy if exists "anon_read_active_agents_login" on public.agents;
-- Legacy names from older setups (no-ops when absent).
drop policy if exists "anon_read_active_agents" on public.agents;
drop policy if exists "anon_manage_agents" on public.agents;

-- Defense in depth: with no anon policy RLS already hides every row, but also remove
-- the column-level SELECT grant so anon cannot even probe the table.
revoke all on table public.agents from anon;

commit;

-- Verify (expect no rows with roles = {anon}):
--   select policyname, roles, cmd from pg_policies
--   where schemaname = 'public' and tablename = 'agents';
