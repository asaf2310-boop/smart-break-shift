import { addDays, differenceInCalendarDays, format } from "date-fns";
import { he } from "date-fns/locale";
import {
  HOLIDAY_EVE_DATES,
  LUNCH_BREAK_SLOTS,
  SHORT_BREAK_SLOTS,
  formatDateStr,
  getIsraelDateStr,
  isAgentOnApprovedVacation,
  parseDateStrLocal,
} from "@/constants/scheduling";
import { agentOwnsBreakRegistration } from "@/lib/breakCapacity";

/* ── Shifts ─────────────────────────────────────────────── */

export const SHIFTS = {
  morning: { type: "morning", label: "משמרת בוקר", short: "בוקר", start: "08:00", end: "16:00" },
  evening: { type: "evening", label: "משמרת ערב", short: "ערב", start: "09:00", end: "17:00" },
};
const HOLIDAY_EVE = { type: "morning", label: "ערב חג", short: "ערב חג", start: "09:00", end: "14:00" };

export const isHolidayEve = (dateStr) => HOLIDAY_EVE_DATES.includes(dateStr);
export const shiftInfo = (type, dateStr) =>
  isHolidayEve(dateStr) ? HOLIDAY_EVE : SHIFTS[type] || SHIFTS.morning;

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const shiftHours = (s) => (toMinutes(s.end) - toMinutes(s.start)) / 60;

/** Israel wall-clock time, in minutes (fractional) since midnight. */
const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jerusalem",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
export function nowMinutes(now) {
  const [h, m, s] = clockFormat.format(now).split(":").map(Number);
  return h * 60 + m + s / 60;
}
export const clockLabel = (now) => clockFormat.format(now).slice(0, 5);

/* ── Breaks ─────────────────────────────────────────────── */

export const BREAKS = {
  short: { type: "short", label: "הפסקה קצרה", tab: "10 דקות", minutes: 10, slots: SHORT_BREAK_SLOTS },
  lunch: { type: "lunch", label: "הפסקת צהריים", tab: "צהריים", minutes: 30, slots: LUNCH_BREAK_SLOTS },
};
export const slotStart = (slot) => slot.split("-")[0];
export const slotEnd = (slot) => slot.split("-")[1];

/** "past" | "now" | "next" for a slot on `dateStr`. */
export function slotPhase(slot, dateStr, now) {
  const today = getIsraelDateStr(now);
  if (dateStr !== today) return dateStr < today ? "past" : "next";
  const t = nowMinutes(now);
  if (t >= toMinutes(slotEnd(slot))) return "past";
  return t >= toMinutes(slotStart(slot)) ? "now" : "next";
}

export const sortBySlot = (rows) => [...rows].sort((a, b) => a.time_slot.localeCompare(b.time_slot));

export const breaksOf = (registrations, name) =>
  sortBySlot(registrations.filter((r) => agentOwnsBreakRegistration(r, name)));

/* ── One status per person ──────────────────────────────── */

export const STATUS = {
  working: { label: "זמינים", one: "במשמרת", tone: "ok", color: "#66e1c4" },
  break: { label: "בהפסקה", one: "בהפסקה", tone: "warn", color: "#ffc776" },
  before: { label: "טרם התחילו", one: "לפני המשמרת", tone: "info", color: "#8b9bff" },
  after: { label: "סיימו משמרת", one: "סיום משמרת", tone: "muted", color: "#c3cedf" },
  off: { label: "לא במשמרת", one: "לא במשמרת", tone: "muted", color: "#7d8fab", hollow: true },
  vacation: { label: "בחופש", one: "בחופש", tone: "muted", color: "#8192b0" },
};

/**
 * The single source for "what is this person doing on this day". Every screen
 * uses it, so a person can never be shown as working and on vacation at once.
 * Precedence: approved vacation → shift (break / before / during / after) → off.
 */
export function dayStatus({ name, dateStr, now, shifts, vacations, breaks = [], published = true }) {
  if (isAgentOnApprovedVacation(name, dateStr, vacations)) return { key: "vacation" };
  if (parseDateStrLocal(dateStr).getDay() > 4) return { key: "off", weekend: true };
  const row = shifts.find((r) => r.date === dateStr && r.agent_name === name);
  if (!row) return published ? { key: "off" } : { key: "unpublished" };

  const shift = shiftInfo(row.shift_type, dateStr);
  const today = getIsraelDateStr(now);
  if (dateStr > today) return { key: "before", shift };
  if (dateStr < today) return { key: "after", shift };
  const t = nowMinutes(now);
  if (t < toMinutes(shift.start)) return { key: "before", shift };
  if (t >= toMinutes(shift.end)) return { key: "after", shift };
  const current = breaksOf(breaks, name).find((r) => slotPhase(r.time_slot, dateStr, now) === "now");
  return current ? { key: "break", shift, current } : { key: "working", shift };
}

/* ── Hebrew dates ───────────────────────────────────────── */

const asDate = (d) => (typeof d === "string" ? parseDateStrLocal(d) : d);
const fmt = (d, pattern) => format(asDate(d), pattern, { locale: he });
export const dayName = (d) => fmt(d, "EEEE").replace("יום ", "");
export const longDate = (d) => `יום ${dayName(d)}, ${fmt(d, "d בMMMM")}`;
export const shortDate = (d) => fmt(d, "d בMMMM");
export const numericDate = (d) => fmt(d, "d.M");

export function rangeLabel(from, to) {
  const a = asDate(from);
  const b = asDate(to);
  if (formatDateStr(a) === formatDateStr(b)) return shortDate(a);
  return a.getMonth() === b.getMonth()
    ? `\u2066${a.getDate()}–${b.getDate()}\u2069 ב${fmt(b, "MMMM")}`
    : `${shortDate(a)} – ${shortDate(b)}`;
}
/** The week with its year, and the month (or months) it falls in. */
export function weekRangeYear(weekStart) {
  const end = addDays(weekStart, 4);
  if (weekStart.getFullYear() !== end.getFullYear()) return `${fmt(weekStart, "d בMMMM yyyy")} – ${fmt(end, "d בMMMM yyyy")}`;
  return `${rangeLabel(weekStart, end)} ${end.getFullYear()}`;
}
export function weekMonth(weekStart) {
  const end = addDays(weekStart, 4);
  if (weekStart.getMonth() === end.getMonth()) return fmt(end, "LLLL yyyy");
  return `${fmt(weekStart, weekStart.getFullYear() === end.getFullYear() ? "LLLL" : "LLLL yyyy")} – ${fmt(end, "LLLL yyyy")}`;
}
export const weekRange = (weekStart) => rangeLabel(weekStart, addDays(weekStart, 4));

export function relativeDay(dateStr, todayStr) {
  const diff = differenceInCalendarDays(asDate(dateStr), asDate(todayStr));
  if (diff === 0) return "היום";
  if (diff === 1) return "מחר";
  if (diff === -1) return "אתמול";
  return `יום ${dayName(dateStr)}`;
}

export function deadlineLabel(date) {
  const day = getIsraelDateStr(date);
  return `${dayName(day)} ${numericDate(day)}, ${clockLabel(date)}`;
}

export function greeting(now) {
  const h = nowMinutes(now) / 60;
  if (h >= 5 && h < 12) return "בוקר טוב";
  if (h >= 12 && h < 17) return "צהריים טובים";
  return h >= 17 && h < 21 ? "ערב טוב" : "לילה טוב";
}

export function durationLabel(minutes, { full = false } = {}) {
  const m = Math.max(1, Math.ceil(minutes));
  if (m === 1) return "דקה";
  if (m < 60) return `${m} דקות`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const hours = h === 1 ? "שעה" : h === 2 ? "שעתיים" : `${h} שעות`;
  if (!rest) return hours;
  if (full && rest === 1) return `${hours} ודקה`;
  return `${hours} ו־${rest} ${full ? "דקות" : "דק׳"}`;
}
/** "נותרו 5 שעות ו־7 דקות", with the verb that fits the number. */
export const leftLabel = (minutes) => `${[1, 60].includes(Math.max(1, Math.ceil(minutes))) ? "נותרה" : "נותרו"} ${durationLabel(minutes, { full: true })}`;

export const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";
export const countLabel = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
