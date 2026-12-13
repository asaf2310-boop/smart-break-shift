-- Phase 23: two-step agent password reset (one-time SMS code).
--
-- Before: the unauthenticated `request_password_reset` action replaced the agent's
-- real password with a temporary one and SMSed it, so anyone who knew an agent's
-- email could lock them out repeatedly.
--
-- After: step 1 stores only an HMAC of a random 6-digit code + expiry + attempt
-- counter here and SMSes the code; the existing password stays valid. Step 2
-- (`confirm_password_reset`) verifies the code (constant-time, max attempts,
-- single use) and only then sets the password the agent chose.
--
-- Access: RLS enabled with NO policies, and all privileges revoked from anon /
-- authenticated -> only the service role (server/agent/agentPasswordResetService.js)
-- can read or write. Safe to re-run.

begin;

create table if not exists public.agent_password_reset_codes (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  code_hash text not null,
  salt text not null,
  purpose text not null default 'reset',
  expires_at timestamptz not null,
  attempts int not null default 0,
  max_attempts int not null default 5,
  consumed_at timestamptz,
  request_ip text,
  created_at timestamptz not null default now(),
  constraint agent_password_reset_codes_purpose_chk
    check (purpose in ('reset', 'first_login')),
  constraint agent_password_reset_codes_attempts_chk
    check (attempts >= 0 and max_attempts > 0)
);

create index if not exists idx_agent_password_reset_codes_agent_created
  on public.agent_password_reset_codes (agent_id, created_at desc);

create index if not exists idx_agent_password_reset_codes_expires
  on public.agent_password_reset_codes (expires_at);

alter table public.agent_password_reset_codes enable row level security;
alter table public.agent_password_reset_codes force row level security;

revoke all on table public.agent_password_reset_codes from anon;
revoke all on table public.agent_password_reset_codes from authenticated;
revoke all on table public.agent_password_reset_codes from public;
grant all on table public.agent_password_reset_codes to service_role;

comment on table public.agent_password_reset_codes is
  'One-time SMS codes for agent password reset (hash only). Service role only - no RLS policies by design.';

commit;
