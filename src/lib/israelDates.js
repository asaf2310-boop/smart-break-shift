import { format } from "date-fns";
import { getNow } from "@/lib/appClock";

/**
 * Pure date helpers, without imports from the data layer, so the demo store can
 * use them while constants/scheduling.js is still loading.
 */
export const BREAK_REGISTRATION_TIMEZONE = "Asia/Jerusalem";

export function getWeekStart(date) {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay());
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatDateStr(date) {
  return format(date, "yyyy-MM-dd");
}

export function parseDateStrLocal(dateStr) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** yyyy-MM-dd for the calendar day in Israel (DST-safe). */
export function getIsraelDateStr(now = getNow()) {
  const { year, month, day } = getZonedDateTimeParts(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getZonedDateTimeParts(date, timeZone = BREAK_REGISTRATION_TIMEZONE) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** UTC Date for wall-clock time on `dateStr` in Israel (DST-safe). */
export function zonedDateTimeToUtc(
  dateStr,
  hour,
  minute = 0,
  second = 0,
  timeZone = BREAK_REGISTRATION_TIMEZONE
) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  if (!y || !m || !d) return new Date(NaN);

  let utcMs = Date.UTC(y, m - 1, d, hour, minute, second);
  for (let i = 0; i < 6; i++) {
    const p = getZonedDateTimeParts(new Date(utcMs), timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const want = Date.UTC(y, m - 1, d, hour, minute, second);
    utcMs += want - asUtc;
  }
  return new Date(utcMs);
}
