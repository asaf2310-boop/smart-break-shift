-- Phase 25: serialize break-slot capacity checks (prevent double-booking).
--
-- check_break_slot_capacity() counted existing rows without any lock, so two
-- concurrent INSERTs for the same (date, time_slot, break_type) could both see
-- "count < max" and both commit, over-filling the slot.
--
-- Fix: take a transaction-scoped advisory lock keyed on the slot before counting.
-- Concurrent inserts into the SAME slot now run the check one after another; the
-- second waits until the first transaction commits/rolls back, and then (READ
-- COMMITTED: each statement takes a fresh snapshot) sees the committed row.
-- Different slots use different keys and do not block each other.
--
-- Semantics are otherwise identical to supabase/set_break_capacity_two.sql
-- (lunch default 2, short default 1, other 1, raise 'break_slot_full').
-- search_path pinned as in security_phase22 (linter 0011).
--
-- Safe to re-run. The trigger itself (trg_break_registration_capacity) is unchanged;
-- it is re-created only to make this file self-contained.

begin;

create or replace function public.check_break_slot_capacity()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  max_slots int;
  current_count int;
begin
  -- Serialize concurrent capacity checks for the same slot (released at commit/rollback).
  perform pg_advisory_xact_lock(
    hashtext(
      'break_slot_capacity|' || coalesce(new.date::text, '') || '|' ||
      coalesce(new.time_slot::text, '') || '|' || coalesce(new.break_type::text, '')
    )
  );

  select case new.break_type
    when 'lunch' then coalesce(bs.lunch_max_per_slot, 2)
    when 'short' then coalesce(bs.short_max_per_slot, 1)
    else 1
  end
  into max_slots
  from break_settings bs
  where bs.date = new.date;

  if max_slots is null then
    max_slots := case when new.break_type = 'lunch' then 2 else 1 end;
  end if;

  select count(*)::int
  into current_count
  from break_registrations
  where date = new.date
    and time_slot = new.time_slot
    and break_type = new.break_type;

  if current_count >= max_slots then
    raise exception 'break_slot_full';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_break_registration_capacity on public.break_registrations;
create trigger trg_break_registration_capacity
before insert on public.break_registrations
for each row
execute function public.check_break_slot_capacity();

commit;
