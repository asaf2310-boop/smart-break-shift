import { getNow } from "@/lib/appClock";
import { getAgentSession } from "@/lib/agentAuth";

/**
 * Audit log of the workforce demo. Holds the workforce subset of the actions the
 * production server writes to security_audit_log, with the same labels. In the
 * demo there is no server: entries live in the visitor's browser only.
 */
export const AUDIT_KEY = "aic-workforce-audit-v1";
const MAX_ENTRIES = 200;

export const AUDIT_ACTIONS = {
  admin_update_vacation_request: "עדכון בקשת חופש",
  admin_create_break_registration: "יצירת הרשמת הפסקה",
  admin_delete_break_registration: "מחיקת הרשמת הפסקה",
  admin_agent_create: "יצירת נציג",
  admin_agent_update: "עדכון נציג",
  admin_agent_modules: "עדכון הרשאות לנציג",
  admin_agent_block: "חסימת נציג",
  admin_agent_unblock: "ביטול חסימת נציג",
  admin_agent_delete: "מחיקת נציג",
  admin_set_password: "הגדרת סיסמה",
  send_schedule_sms: "שליחת SMS שיבוץ",
};

/** Opening entries, like the samples of the previous demo. */
const SAMPLES = [
  [12, "admin_update_vacation_request", "תמר גולן", "אושרה"],
  [55, "admin_create_break_registration", "עומר חדד", "הפסקת צהריים 13:00"],
  [140, "admin_agent_modules", "רועי שגב", "הפסקות, משמרות"],
  [60 * 26, "admin_agent_create", "רועי שגב", ""],
  [60 * 49, "admin_set_password", "שירה אלון", ""],
];

export function readAudit() {
  try {
    const saved = JSON.parse(localStorage.getItem(AUDIT_KEY));
    if (Array.isArray(saved)) return saved;
  } catch {
    // Unreadable log: start again from the samples.
  }
  const now = getNow().getTime();
  const rows = SAMPLES.map(([minutes, action, subject, detail], i) => ({
    id: `sample-${i}`,
    at: new Date(now - minutes * 60000).toISOString(),
    action,
    actor: "מיכל שחר",
    subject,
    detail,
  }));
  localStorage.setItem(AUDIT_KEY, JSON.stringify(rows));
  return rows;
}

export function recordAudit(action, subject, detail = "") {
  const rows = readAudit();
  const at = getNow();
  rows.unshift({
    id: `${at.getTime()}-${rows.length}-${Math.random().toString(36).slice(2, 7)}`,
    at: at.toISOString(),
    action,
    actor: getAgentSession()?.displayName || "",
    subject,
    detail,
  });
  localStorage.setItem(AUDIT_KEY, JSON.stringify(rows.slice(0, MAX_ENTRIES)));
}
