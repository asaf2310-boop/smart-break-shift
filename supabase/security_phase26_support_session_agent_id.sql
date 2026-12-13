-- =============================================================================
-- שלב 26 — בעלות על סשן תמיכה לפי מזהה יציב (agent_auth_user_id) במקום שם תצוגה
-- =============================================================================
-- הרץ ב-Supabase → SQL Editor (בטוח להרצה חוזרת). דורש: security_phase9_agent_rls.sql.
--
-- מה זה עושה:
--   • מוסיף עמודה nullable support_sessions.agent_auth_user_id (uuid = auth.users.id של הנציג) + אינדקס
--   • טריגר: ב-INSERT ע"י משתמש מחובר — העמודה נקבעת ל-auth.uid() (הלקוח לא יכול לבחור מזהה אחר);
--     ב-UPDATE — העמודה קבועה לאחר שנקבעה; שורות ישנות (null) מקבלות את auth.uid() כשהבעלים לפי שם מעדכן אותן.
--     service_role (auth.uid() = null) — ללא שינוי.
--   • בעלות (RLS + auth_owns_support_session): אם לשורה יש agent_auth_user_id — השוואה ל-auth.uid() בלבד;
--     אחרת (שורות ישנות) — fallback להשוואת שם כמו קודם. מנהל — גישה כמו קודם.
--
-- הקוד בשרת (server/support/supportSessionOwnership.js) עובד גם לפני הרצת הקובץ (fail-soft).
-- =============================================================================

begin;

alter table public.support_sessions
  add column if not exists agent_auth_user_id uuid;

create index if not exists idx_support_sessions_agent_auth_user_id
  on public.support_sessions(agent_auth_user_id)
  where agent_auth_user_id is not null;

-- ── טריגר: קביעת מזהה הנציג ──────────────────────────────────────────────────
create or replace function public.support_sessions_stamp_agent_auth_user_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    -- service_role / שרת: ערך מפורש נשמר; ב-UPDATE לא מוחקים ערך קיים
    if tg_op = 'UPDATE' and new.agent_auth_user_id is null then
      new.agent_auth_user_id := old.agent_auth_user_id;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.agent_auth_user_id := v_uid;
    return new;
  end if;

  -- UPDATE (כולל upsert על שורה קיימת)
  if old.agent_auth_user_id is not null then
    new.agent_auth_user_id := old.agent_auth_user_id;
  elsif public.auth_agent_owns_name(old.agent_name) then
    new.agent_auth_user_id := v_uid;
  else
    new.agent_auth_user_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_support_sessions_stamp_agent_auth_user_id on public.support_sessions;
create trigger trg_support_sessions_stamp_agent_auth_user_id
  before insert or update on public.support_sessions
  for each row execute function public.support_sessions_stamp_agent_auth_user_id();

-- ── בעלות: מזהה קודם, שם רק לשורות ישנות ────────────────────────────────────
create or replace function public.auth_owns_support_session_row(
  p_agent_auth_user_id uuid,
  p_agent_name text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_agent_auth_user_id is not null then p_agent_auth_user_id = auth.uid()
    else public.auth_agent_owns_name(p_agent_name)
  end;
$$;

create or replace function public.auth_owns_support_session(p_session_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.support_sessions s
    where s.id = p_session_id
      and public.auth_owns_support_session_row(s.agent_auth_user_id, s.agent_name)
  );
$$;

grant execute on function public.auth_owns_support_session_row(uuid, text) to authenticated;
grant execute on function public.auth_owns_support_session(text) to authenticated;

-- ── מדיניות RLS על support_sessions (מחליף את שלב 9) ─────────────────────────
drop policy if exists authenticated_select_support_sessions on public.support_sessions;
drop policy if exists authenticated_update_support_sessions on public.support_sessions;
drop policy if exists authenticated_delete_support_sessions on public.support_sessions;

create policy authenticated_select_support_sessions on public.support_sessions
  for select to authenticated
  using (
    public.auth_owns_support_session_row(agent_auth_user_id, agent_name)
    or public.auth_agent_is_admin()
  );

-- WITH CHECK: הטריגר כבר קבע agent_auth_user_id לפני הבדיקה
create policy authenticated_update_support_sessions on public.support_sessions
  for update to authenticated
  using (
    public.auth_owns_support_session_row(agent_auth_user_id, agent_name)
    or public.auth_agent_is_admin()
  )
  with check (
    public.auth_owns_support_session_row(agent_auth_user_id, agent_name)
    or public.auth_agent_is_admin()
  );

create policy authenticated_delete_support_sessions on public.support_sessions
  for delete to authenticated
  using (
    public.auth_owns_support_session_row(agent_auth_user_id, agent_name)
    or public.auth_agent_is_admin()
  );

-- authenticated_insert_support_sessions (שלב 9) נשאר: with check auth_agent_owns_name(agent_name)

commit;
