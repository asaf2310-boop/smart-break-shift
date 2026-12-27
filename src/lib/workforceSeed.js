import {
  formatDateStr,
  getIsraelDateStr,
  getWeekStart,
  parseDateStrLocal,
  zonedDateTimeToUtc,
} from "@/lib/israelDates";
import { addDays, differenceInCalendarDays } from "date-fns";

/**
 * Fictional team of the AllInCenter workforce demo. All names, phones and
 * addresses are invented; the data lives in the visitor's browser only.
 */
export const WORKFORCE_EMPLOYEE_ID = "wf_noa";
export const WORKFORCE_MANAGER_ID = "wf_manager";

const NOA = "נועה לוי";
const YAEL = "יעל ברק";
const ITAY = "איתי כהן";
const MAYA = "מאיה רוזן";
const DANIEL = "דניאל פרץ";
const SHIRA = "שירה אלון";
const OMER = "עומר חדד";
const TAMAR = "תמר גולן";
const ROEI = "רועי שגב";

const user = (id, name, n, isAdmin = false) => ({
  id,
  name,
  email: `${id.replace("wf_", "")}@demo.local`,
  phone: `05000000${String(n).padStart(2, "0")}`,
  isAdmin,
});

export const WORKFORCE_SEED_USERS = [
  user(WORKFORCE_MANAGER_ID, "מיכל שחר", 10, true),
  user(WORKFORCE_EMPLOYEE_ID, NOA, 11),
  user("wf_yael", YAEL, 12),
  user("wf_itay", ITAY, 13),
  user("wf_maya", MAYA, 14),
  user("wf_daniel", DANIEL, 15),
  user("wf_shira", SHIRA, 16),
  user("wf_omer", OMER, 17),
  user("wf_tamar", TAMAR, 18),
  user("wf_roei", ROEI, 19),
];

export const WORKFORCE_BREAK_LIMITS = { short_max_per_slot: 2, lunch_max_per_slot: 3 };

// Sunday to Thursday.
const WORK_DAYS = 5;
let sequence = 0;
const id = (prefix) => `${prefix}_${Date.now().toString(36)}_${(sequence += 1)}`;

const DAY_BREAKS = [
  [YAEL, "short", "10:50-11:00"],
  [ITAY, "short", "10:50-11:00"],
  [MAYA, "short", "11:00-11:10"],
  [DANIEL, "short", "11:10-11:20"],
  [SHIRA, "short", "11:10-11:20"],
  [OMER, "short", "11:20-11:30"],
  [NOA, "short", "11:30-11:40"],
  [YAEL, "lunch", "12:30-13:00"],
  [ITAY, "lunch", "12:30-13:00"],
  [DANIEL, "lunch", "13:00-13:30"],
  [SHIRA, "lunch", "13:00-13:30"],
  [OMER, "lunch", "13:00-13:30"],
  [MAYA, "lunch", "13:30-14:00"],
];

function dayBreakSettings(date) {
  return {
    id: id("settings"),
    date,
    ...WORKFORCE_BREAK_LIMITS,
    show_shortage_notice: false,
    registration_override_open: true,
  };
}

/** Bookings for `date`, only for people who actually work that day. */
function dayBreaks(date, shiftRegistrations, vacationRequests, users) {
  const active = new Set(users);
  const onShift = new Set(
    shiftRegistrations.filter((r) => r.date === date).map((r) => r.agent_name)
  );
  for (const v of vacationRequests) {
    if (v.date === date && v.status === "approved") onShift.delete(v.agent_name);
  }
  return DAY_BREAKS.filter(([name]) => active.has(name) && onShift.has(name)).map(
    ([agent_name, break_type, time_slot]) => ({
      id: id("break"),
      agent_name,
      date,
      break_type,
      time_slot,
      created_at: new Date().toISOString(),
    })
  );
}

/** The regular deadline is Wednesday 16:00. On Thursday the manager has extended it. */
function thursdayExtension(todayStr) {
  const today = parseDateStrLocal(todayStr);
  if (today.getDay() !== 4) return null;
  return {
    id: id("cws"),
    week_start: formatDateStr(addDays(getWeekStart(today), 7)),
    submission_override_open: false,
    deadline_extended_until: zonedDateTimeToUtc(todayStr, 20).toISOString(),
  };
}

const SEED_NAMES = WORKFORCE_SEED_USERS.filter((u) => !u.isAdmin).map((u) => u.name);

export function createWorkforceSeed(todayStr = getIsraelDateStr()) {
  const today = parseDateStrLocal(todayStr);
  const weekStart = getWeekStart(today);
  const nextStart = addDays(weekStart, 7);
  const todayIndex = Math.min(today.getDay(), WORK_DAYS - 1);
  const day = (i) => formatDateStr(addDays(weekStart, i));
  const next = (i) => formatDateStr(addDays(nextStart, i));

  const morning = [NOA, YAEL, ITAY, MAYA];
  const evening = [DANIEL, SHIRA, OMER];
  const noaDayOff = (todayIndex + 3) % WORK_DAYS;
  const shiftRegistrations = [];
  const assign = (agent_name, i, shift_type) =>
    shiftRegistrations.push({ id: id("shift"), agent_name, date: day(i), shift_type });

  for (let i = 0; i < WORK_DAYS; i += 1) {
    const swap = Math.abs(i - todayIndex) % 2 === 1;
    for (const name of morning) {
      if (name === NOA && i === noaDayOff) continue;
      assign(name, i, swap ? "evening" : "morning");
    }
    for (const name of evening) assign(name, i, swap ? "morning" : "evening");
    if (i < todayIndex) assign(TAMAR, i, "morning");
    if (i !== todayIndex) assign(ROEI, i, "evening");
  }

  const vacation = (agent_name, date, status, note) => ({
    id: id("vacation"),
    agent_name,
    date,
    status,
    note,
    created_at: new Date().toISOString(),
  });
  const vacationRequests = [];
  for (let i = todayIndex; i < WORK_DAYS; i += 1) {
    vacationRequests.push(vacation(TAMAR, day(i), "approved", "חופשה משפחתית"));
  }
  vacationRequests.push(
    vacation(TAMAR, next(0), "approved", "חופשה משפחתית"),
    vacation(NOA, formatDateStr(addDays(weekStart, -4)), "approved", "סידורים אישיים"),
    vacation(SHIRA, next(1), "pending", "אירוע משפחתי"),
    vacation(SHIRA, next(2), "pending", "אירוע משפחתי"),
    vacation(ROEI, next(4), "pending", "טיול עם הילדים")
  );

  const blocked = (agent_name, i, shift_type, note = "") => ({
    id: id("unavailable"),
    agent_name,
    date: next(i),
    shift_type,
    reason: "unavailable",
    note,
  });
  const extension = thursdayExtension(todayStr);

  return {
    meta: { day: todayStr, weekStart: formatDateStr(weekStart) },
    breakRegistrations: dayBreaks(todayStr, shiftRegistrations, vacationRequests, SEED_NAMES),
    breakSettings: [dayBreakSettings(todayStr)],
    shiftRegistrations,
    shiftUnavailabilities: [
      // A believable mix: every day some people can only do the morning.
      blocked(YAEL, 0, "evening", "לימודים אחר הצהריים"),
      blocked(YAEL, 1, "evening"),
      blocked(YAEL, 2, "evening", "לימודים אחר הצהריים"),
      blocked(YAEL, 3, "evening"),
      blocked(ITAY, 1, "evening"),
      blocked(ITAY, 2, "evening", "אימון קבוע"),
      blocked(ITAY, 3, "evening"),
      blocked(ITAY, 4, "evening"),
      blocked(MAYA, 0, "evening", "איסוף מהגן"),
      blocked(MAYA, 1, "evening", "איסוף מהגן"),
      blocked(MAYA, 3, "evening", "איסוף מהגן"),
      blocked(MAYA, 4, "evening", "איסוף מהגן"),
      blocked(DANIEL, 0, "evening"),
      blocked(DANIEL, 1, "evening"),
      blocked(DANIEL, 2, "evening"),
      blocked(DANIEL, 3, "morning", "פגישה בבוקר"),
      blocked(DANIEL, 4, "evening"),
      blocked(OMER, 0, "evening"),
      blocked(OMER, 2, "evening", "קורס ערב"),
      blocked(OMER, 3, "morning", "תור לרופא"),
      blocked(OMER, 3, "evening", "מנוחה אחרי הטיפול"),
      blocked(OMER, 4, "evening"),
    ],
    vacationRequests,
    constraintConfirmations: [YAEL, ITAY, MAYA, DANIEL, OMER].map((agent_name) => ({
      id: id("confirm"),
      agent_name,
      week_start: next(0),
      confirmed_at: new Date().toISOString(),
    })),
    constraintsWeekSettings: extension ? [extension] : [],
    chatMessages: [],
    chatPresence: [],
  };
}

const shiftDate = (dateStr, days) => formatDateStr(addDays(parseDateStrLocal(dateStr), days));

/**
 * Moves a stored demo to the current calendar day without discarding what the
 * visitor did: a new week shifts every dated row by whole weeks, and a new day
 * gets its own break bookings. Returns true when the store changed.
 */
export function rollWorkforceStore(store, todayStr = getIsraelDateStr()) {
  if (store.meta.day === todayStr) return false;
  const weekStart = formatDateStr(getWeekStart(parseDateStrLocal(todayStr)));
  const days = differenceInCalendarDays(
    parseDateStrLocal(weekStart),
    parseDateStrLocal(store.meta.weekStart)
  );

  if (days !== 0) {
    for (const key of ["shiftRegistrations", "shiftUnavailabilities", "vacationRequests"]) {
      store[key] = (store[key] || []).map((r) => ({ ...r, date: shiftDate(r.date, days) }));
    }
    for (const key of ["constraintConfirmations", "constraintsWeekSettings"]) {
      store[key] = (store[key] || []).map((r) => ({
        ...r,
        week_start: shiftDate(r.week_start, days),
        ...(r.deadline_extended_until
          ? {
              deadline_extended_until: new Date(
                new Date(r.deadline_extended_until).getTime() + days * 86400000
              ).toISOString(),
            }
          : {}),
      }));
    }
    store.breakRegistrations = [];
    store.breakSettings = [];
    // The published-week marker holds absolute dates; it is recomputed from the data.
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem("shift-schedule-last-published");
      sessionStorage.removeItem("shift-schedule-last-published");
    }
  }

  if (!store.breakRegistrations.some((r) => r.date === todayStr)) {
    const names = new Set(store.shiftRegistrations.map((r) => r.agent_name));
    store.breakRegistrations.push(
      ...dayBreaks(todayStr, store.shiftRegistrations, store.vacationRequests, names)
    );
  }
  if (!store.breakSettings.some((s) => s.date === todayStr)) {
    store.breakSettings.push(dayBreakSettings(todayStr));
  }
  const extension = thursdayExtension(todayStr);
  if (extension && !store.constraintsWeekSettings.some((s) => s.week_start === extension.week_start)) {
    store.constraintsWeekSettings.push(extension);
  }
  store.meta = { day: todayStr, weekStart };
  return true;
}
