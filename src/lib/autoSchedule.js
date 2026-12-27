import { format } from "date-fns";
import {
  HOLIDAY_EVE_DATES,
  getEligibleEveningShiftAgents,
  getEligibleHolidayEveShiftAgents,
  getEligibleMorningShiftAgents,
  resolveToCanonicalAgentName,
} from "@/constants/scheduling";

// Auto-schedule algorithm:
// - ערב 09:00–17:00: כל הנציגים הפעילים שלא חסמו את המשמרת ואין חופש מאושר (גם אם לא הגישו אילוצים)
// - בוקר 08:00–16:00: רק מי שחסם ערב אך זמין לבוקר
// - נציג חסום / חופש מאושר — לא משובץ
// - נציג אחד לכל היותר במשמרת אחת ביום
function trackAssignedAgents(assignedToday, agentNames) {
  for (const name of agentNames) {
    assignedToday.add(resolveToCanonicalAgentName(name));
  }
}

export function buildAutoSchedule(
  weekDays,
  unavailabilities,
  vacationRequests,
  blockedAgentNames = new Set(),
  agentPool = []
) {
  const schedule = {};

  for (const date of weekDays) {
    const dateStr = format(date, "yyyy-MM-dd");
    const isHolidayEve = HOLIDAY_EVE_DATES.includes(dateStr);
    const assignedToday = new Set();

    if (isHolidayEve) {
      const holidayAgents = getEligibleHolidayEveShiftAgents(
        dateStr,
        agentPool,
        blockedAgentNames,
        unavailabilities,
        vacationRequests,
        assignedToday
      );
      schedule[`${dateStr}|holiday_eve`] = holidayAgents;
      trackAssignedAgents(assignedToday, holidayAgents);
      continue;
    }

    const eveningAgents = getEligibleEveningShiftAgents(
      dateStr,
      agentPool,
      blockedAgentNames,
      unavailabilities,
      vacationRequests,
      assignedToday
    );
    schedule[`${dateStr}|evening`] = eveningAgents;
    trackAssignedAgents(assignedToday, eveningAgents);

    schedule[`${dateStr}|morning`] = getEligibleMorningShiftAgents(
      dateStr,
      agentPool,
      blockedAgentNames,
      unavailabilities,
      vacationRequests,
      assignedToday
    );
  }

  return schedule;
}
