import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays } from "date-fns";
import { dataClient } from "@/api/client";
import { listManagedAgents } from "@/lib/agentsApi";
import { getNow } from "@/lib/appClock";
import { useAgentSession } from "@/hooks/useAgentSession";
import {
  formatDateStr,
  getActiveSchedulingAgentNames,
  getBlockedAgentNames,
  getConstraintsSubmissionWeekStart,
  getEffectiveConstraintsDeadline,
  getIsraelDateStr,
  getWeekDays,
  getWeekStartIsrael,
  isConstraintsSubmissionClosed,
} from "@/constants/scheduling";
import { fetchWeekShiftRegistrations } from "@/lib/shiftScheduleQuery";
import { dayStatus, shiftHours } from "./domain";

/* ── Clock: one shared timer for the whole app ──────────── */

const listeners = new Set();
let timer = null;
const tick = () => listeners.forEach((l) => l());
// A phone pauses timers in the background: catch up the moment the screen is back.
const onVisible = () => document.visibilityState === "visible" && tick();
function subscribeClock(fn) {
  listeners.add(fn);
  if (!timer) {
    timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      timer = null;
    }
  };
}

/** Current demo time. Re-renders only when the requested step (seconds) passes. */
export function useNow(stepSeconds = 30) {
  const snapshot = useCallback(() => {
    const step = stepSeconds * 1000;
    return Math.floor(getNow().getTime() / step) * step;
  }, [stepSeconds]);
  const ms = useSyncExternalStore(subscribeClock, snapshot);
  // `ms` is the tick: a new Date only when the step passes.
  return useMemo(() => getNow(), [ms]);
}

export function useToday() {
  const now = useNow(30);
  const today = getIsraelDateStr(now);
  const weekStart = useMemo(() => getWeekStartIsrael(getNow()), [today]);
  return { now, today, weekStart };
}

/* ── Demo store queries (refreshed by the store-changed event) ── */

const EMPTY = [];
const useRows = (queryKey, queryFn) => {
  const { data, isPending, isError, refetch } = useQuery({ queryKey, queryFn, staleTime: 0, retry: 1 });
  return { rows: data ?? EMPTY, isPending, isError, refetch };
};

/** Employees only. The manager account is not part of the scheduling pool. */
export function useTeam() {
  const q = useRows(["managed-agents"], listManagedAgents);
  return useMemo(() => {
    const members = q.rows
      .filter((a) => !a.isAdmin && a.active !== false)
      .sort((a, b) => a.name.localeCompare(b.name, "he"));
    return {
      ...q,
      members,
      names: members.length ? getActiveSchedulingAgentNames(members) : EMPTY,
      blocked: getBlockedAgentNames(members),
    };
  }, [q.rows, q.isPending, q.isError, q.refetch]);
}

export function useBreakDay(dateStr) {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["break-day", dateStr],
    queryFn: async () => {
      const [registrations, settings] = await Promise.all([
        dataClient.entities.BreakRegistration.filter({ date: dateStr }),
        dataClient.entities.BreakSettings.filter({ date: dateStr }),
      ]);
      return { registrations, settings: settings[0] || null };
    },
  });
  return {
    registrations: data?.registrations ?? EMPTY,
    settings: data?.settings ?? null,
    isPending,
    isError,
    refetch,
  };
}

export function useWeekShifts(weekStart) {
  const days = getWeekDays(weekStart);
  return useRows(
    ["shift-registrations", formatDateStr(days[0]), formatDateStr(days[4])],
    () => fetchWeekShiftRegistrations(days)
  );
}

export const useVacations = () =>
  useRows(["vacation-requests", "all"], () => dataClient.entities.VacationRequest.filter({}));

/** The signed-in person's five days of one week, and the sums every screen shows. */
export function useMyWeek(weekStart) {
  const { name } = useMe();
  const now = useNow(30);
  const shifts = useWeekShifts(weekStart);
  const vacations = useVacations();
  const published = shifts.rows.length > 0;
  const days = getWeekDays(weekStart).map((d) => {
    const dateStr = formatDateStr(d);
    return { dateStr, status: dayStatus({ name, dateStr, now, shifts: shifts.rows, vacations: vacations.rows, published }) };
  });
  const working = days.filter((d) => d.status.shift);
  return {
    days,
    rows: shifts.rows,
    published,
    shifts: working.length,
    hours: working.reduce((sum, d) => sum + shiftHours(d.status.shift), 0),
    off: days.filter((d) => d.status.key === "off" || d.status.key === "vacation").length,
    isPending: shifts.isPending || vacations.isPending,
    isError: shifts.isError || vacations.isError,
    refetch: () => {
      shifts.refetch();
      vacations.refetch();
    },
  };
}

export function useUnavailabilities(weekStart) {
  const from = formatDateStr(weekStart);
  const to = formatDateStr(addDays(weekStart, 4));
  return useRows(["shift-unavailabilities", from, to], async () => {
    const rows = await dataClient.entities.ShiftUnavailability.filter({});
    return rows.filter((r) => r.date >= from && r.date <= to);
  });
}

export function useConfirmations(weekStart) {
  const week_start = formatDateStr(weekStart);
  return useRows(["constraint-confirmations", week_start], () =>
    dataClient.entities.ConstraintConfirmation.filter({ week_start })
  );
}

/** Deadline state for the constraints of `weekStart`, by the existing rules. */
export function useConstraintsWindow(weekStart) {
  const week_start = formatDateStr(weekStart);
  const { rows, isPending } = useRows(["constraints-week-settings", week_start], () =>
    dataClient.entities.ConstraintsWeekSettings.filter({ week_start })
  );
  const now = useNow(30);
  const settings = rows[0] || null;
  const submission = getConstraintsSubmissionWeekStart(weekStart);
  return {
    settings,
    isPending,
    deadline: getEffectiveConstraintsDeadline(submission, settings),
    closed: isConstraintsSubmissionClosed(submission, settings, now),
    overrideOpen: settings?.submission_override_open === true,
  };
}

/**
 * Who submitted constraints for the week. Same rule as the existing manager
 * screen: a confirmation, any constraint row, or an approved vacation that week.
 */
export function useSubmissions(weekStart) {
  const { names } = useTeam();
  const confirmations = useConfirmations(weekStart);
  const unavailabilities = useUnavailabilities(weekStart);
  const vacations = useVacations();
  const from = formatDateStr(weekStart);
  const to = formatDateStr(addDays(weekStart, 4));
  return useMemo(() => {
    const done = new Set([
      ...confirmations.rows.map((r) => r.agent_name),
      ...unavailabilities.rows.map((r) => r.agent_name),
      ...vacations.rows
        .filter((v) => v.status === "approved" && v.date >= from && v.date <= to)
        .map((v) => v.agent_name),
    ]);
    return {
      submitted: names.filter((n) => done.has(n)),
      missing: names.filter((n) => !done.has(n)),
      total: names.length,
      isPending: confirmations.isPending || unavailabilities.isPending || vacations.isPending,
    };
  }, [names, confirmations.rows, unavailabilities.rows, vacations.rows, from, to]);
}

/* ── Session ────────────────────────────────────────────── */

export function useMe() {
  const { session, displayName, isLoggedIn, isLikelyLoggedIn } = useAgentSession();
  return {
    name: displayName,
    isManager: session?.isAdmin === true,
    session,
    signedIn: isLoggedIn,
    likelySignedIn: isLikelyLoggedIn,
  };
}

/** Today's status of every active employee, from the one shared rule. */
export function useTeamStatus() {
  const { now, today, weekStart } = useToday();
  const team = useTeam();
  const shifts = useWeekShifts(weekStart);
  const vacations = useVacations();
  const breakDay = useBreakDay(today);
  const people = team.names.map((name) => ({
    name,
    status: dayStatus({
      name,
      dateStr: today,
      now,
      shifts: shifts.rows,
      vacations: vacations.rows,
      breaks: breakDay.registrations,
      published: shifts.rows.length > 0,
    }),
  }));
  const parts = [team, shifts, vacations, breakDay];
  return {
    now,
    today,
    weekStart,
    team,
    people,
    breakDay,
    shifts: shifts.rows,
    vacations: vacations.rows,
    isPending: parts.some((p) => p.isPending),
    isError: parts.some((p) => p.isError),
    refetch: () => parts.forEach((p) => p.refetch()),
  };
}
