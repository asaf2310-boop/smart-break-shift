import { workforceDemoEnabled } from "@/constants/edition";

/**
 * Single source of "now" for scheduling and break rules.
 *
 * Everywhere except the workforce demo edition this is exactly `new Date()`.
 * The demo edition is opened by prospects at any hour, so outside the busy part
 * of a workday it runs a simulated workday clock (always labelled in the UI).
 */
const CLOCK_KEY = "aic-workforce-demo-clock-v1";
const TIMEZONE = "Asia/Jerusalem";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const SIM_START_MINUTES = 10 * 60 + 52;
const LIVE_FROM_MINUTES = 10 * 60 + 30;
const LIVE_TO_MINUTES = 13 * 60 + 15;
const SESSION_MAX_MS = 3 * HOUR_MS;

/** Difference between the Israel wall clock and UTC at `ms`. */
function israelOffsetMs(ms) {
  const parts = {};
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (const p of formatter.formatToParts(new Date(ms))) parts[p.type] = Number(p.value);
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return wall - Math.floor(ms / 1000) * 1000;
}

/** Decides how the demo clock runs for a visitor arriving at `realMs`. Pure. */
export function resolveDemoClock(realMs, stored = null) {
  if (
    stored &&
    Number.isFinite(stored.offsetMs) &&
    Number.isFinite(stored.startedAt) &&
    realMs >= stored.startedAt &&
    realMs - stored.startedAt < SESSION_MAX_MS
  ) {
    return stored;
  }
  const wall = realMs + israelOffsetMs(realMs);
  const midnight = Math.floor(wall / DAY_MS) * DAY_MS;
  const weekday = new Date(wall).getUTCDay();
  const minutes = (wall - midnight) / 60000;
  if (weekday <= 4 && minutes >= LIVE_FROM_MINUTES && minutes <= LIVE_TO_MINUTES) {
    return { offsetMs: 0, startedAt: realMs, simulated: false };
  }
  // Friday / Saturday → the coming Sunday.
  const dayShift = weekday === 5 ? 2 : weekday === 6 ? 1 : 0;
  const simWall = midnight + dayShift * DAY_MS + SIM_START_MINUTES * 60000;
  // Resolve the offset at the target moment so a DST change in between is honoured.
  const simMs = simWall - israelOffsetMs(simWall - israelOffsetMs(simWall));
  return { offsetMs: simMs - realMs, startedAt: realMs, simulated: true };
}

let clock = null;

function getClock() {
  if (clock) return clock;
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(CLOCK_KEY) || "null");
  } catch {
    /* private mode */
  }
  clock = resolveDemoClock(Date.now(), stored);
  try {
    localStorage.setItem(CLOCK_KEY, JSON.stringify(clock));
  } catch {
    /* private mode */
  }
  return clock;
}

export function getNow() {
  if (!workforceDemoEnabled || typeof window === "undefined") return new Date();
  return new Date(Date.now() + getClock().offsetMs);
}

export function isDemoClockSimulated() {
  return workforceDemoEnabled && typeof window !== "undefined" && getClock().simulated === true;
}

/** Demo reset: start the workday scenario again. */
export function restartDemoClock() {
  clock = null;
  try {
    localStorage.removeItem(CLOCK_KEY);
  } catch {
    /* private mode */
  }
}
