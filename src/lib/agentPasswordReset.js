import { demoModeEnabled } from "@/api/demoClient";
import { PASSWORD_MIN_LENGTH, PASSWORD_MIN_LENGTH_MSG } from "@/lib/agentAuth";
import { sendAgentSms } from "@/lib/agentSms";
import { normalizeAgentPhone } from "@/lib/agentPhone";
import { setDemoUserPassword } from "@/lib/appUsersStore";
import { DEMO_AGENT_PHONES } from "@/constants/agentPhones";
import {
  apiConfirmAgentPasswordReset,
  apiRequestAgentPasswordReset,
  apiRequestFirstLogin,
} from "@/lib/agentAuthClient";

/**
 * Two-step password reset (security phase 23):
 *   1. requestAgentPasswordResetCode — one-time numeric code by SMS; the current password
 *      stays valid (nobody can lock an agent out by knowing their email).
 *   2. confirmAgentPasswordResetCode — verify the code and set the agent-chosen password.
 *
 * Production runs entirely server-side (/api/agent-auth). Demo mode simulates the code
 * locally and shows it on screen (no real SMS).
 */

export const RESET_CODE_LENGTH = 6;
const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;
const RESET_COOLDOWN_MS = 60 * 1000;
const DEMO_CODES_KEY = "agent-password-reset-codes-demo-v1";

export const GENERIC_RESET_OK_MSG =
  "אם האימייל רשום במערכת ויש לנציג טלפון מעודכן — נשלח קוד אימות ב-SMS (תקף ל-10 דקות). הסיסמה הנוכחית נשארת בתוקף עד להגדרת סיסמה חדשה.";
export const INVALID_RESET_CODE_MSG =
  "הקוד שגוי, שפג תוקפו או שמוצו מספר הניסיונות. בקש/י קוד חדש ונסה/י שוב.";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/** Digits only — tolerate spaces/dashes pasted from SMS. */
export function normalizeResetCodeInput(code) {
  return String(code || "").replace(/\D/g, "");
}

export function buildResetCodeSmsMessage(code) {
  return `קוד אימות לאיפוס סיסמה: ${code}. תקף ל-10 דקות. אם לא ביקשת — התעלם/י מההודעה; הסיסמה שלך לא שונתה.`;
}

/* ── Demo-only local code store ─────────────────────────────────────────── */

function readDemoCodes() {
  try {
    const raw = sessionStorage.getItem(DEMO_CODES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeDemoCodes(map) {
  try {
    sessionStorage.setItem(DEMO_CODES_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota / private mode */
  }
}

function generateDemoResetCode() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 10 ** RESET_CODE_LENGTH).padStart(RESET_CODE_LENGTH, "0");
}

function resolveDemoAgentPhone(agent) {
  const fromRecord = normalizeAgentPhone(agent?.phone);
  if (fromRecord) return fromRecord;
  if (agent?.displayName) {
    return normalizeAgentPhone(DEMO_AGENT_PHONES[agent.displayName]);
  }
  return "";
}

async function requestDemoResetCode(agent) {
  if (!agent?.id || !agent.email || !agent.active || agent.blocked) {
    return { ok: true, message: GENERIC_RESET_OK_MSG };
  }

  const email = normalizeEmail(agent.email);
  const codes = readDemoCodes();
  const existing = codes[email];
  if (existing?.createdAt && Date.now() - existing.createdAt < RESET_COOLDOWN_MS) {
    const waitSec = Math.ceil((RESET_COOLDOWN_MS - (Date.now() - existing.createdAt)) / 1000);
    return {
      ok: true,
      message: `דמו: קוד נשלח לאחרונה (${existing.code}). ניתן לבקש קוד חדש בעוד ${waitSec} שניות.`,
      demoCode: existing.code,
    };
  }

  const code = generateDemoResetCode();
  codes[email] = {
    agentId: agent.id,
    code,
    createdAt: Date.now(),
    expiresAt: Date.now() + RESET_CODE_TTL_MS,
    attempts: 0,
  };
  writeDemoCodes(codes);

  const phone = resolveDemoAgentPhone(agent);
  if (phone) {
    // Simulated in demo mode (no network); kept for parity with production.
    await sendAgentSms({
      phone,
      message: buildResetCodeSmsMessage(code),
      agentName: agent.displayName,
    }).catch(() => null);
  }

  return {
    ok: true,
    message: `דמו: קוד האימות הוא ${code} (בפרודקשן נשלח ב-SMS בלבד, תקף ל-10 דקות).`,
    demoCode: code,
  };
}

function confirmDemoResetCode({ email, code, newPassword }) {
  const normalized = normalizeEmail(email);
  const codes = readDemoCodes();
  const entry = codes[normalized];
  if (!entry || entry.expiresAt < Date.now() || entry.attempts >= RESET_CODE_MAX_ATTEMPTS) {
    return { ok: false, error: "invalid_code", message: INVALID_RESET_CODE_MSG };
  }

  entry.attempts += 1;
  codes[normalized] = entry;
  writeDemoCodes(codes);

  if (normalizeResetCodeInput(code) !== entry.code) {
    return { ok: false, error: "invalid_code", message: INVALID_RESET_CODE_MSG };
  }

  delete codes[normalized];
  writeDemoCodes(codes);

  try {
    setDemoUserPassword(entry.agentId, newPassword);
  } catch {
    return { ok: false, error: "invalid_code", message: INVALID_RESET_CODE_MSG };
  }
  return { ok: true, message: "הסיסמה עודכנה בהצלחה." };
}

/* ── Public API ─────────────────────────────────────────────────────────── */

/**
 * Step 1 — request a one-time SMS code.
 * Production: `email` only (server resolves the agent; responses never reveal whether it exists).
 * Demo: pass the resolved demo `agent` record.
 * @param {{ email: string, agent?: object | null, purpose?: "reset" | "first_login" }} params
 */
export async function requestAgentPasswordResetCode({ email, agent = null, purpose = "reset" }) {
  if (demoModeEnabled) {
    return requestDemoResetCode(agent);
  }
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return { ok: false, message: "יש להזין אימייל" };
  }
  return purpose === "first_login"
    ? apiRequestFirstLogin(normalized)
    : apiRequestAgentPasswordReset(normalized);
}

/**
 * Step 2 — verify the code and set the new password (min PASSWORD_MIN_LENGTH chars).
 * Does NOT sign in; callers log in with the new password afterwards.
 */
export async function confirmAgentPasswordResetCode({ email, code, newPassword }) {
  const normalizedCode = normalizeResetCodeInput(code);
  if (normalizedCode.length !== RESET_CODE_LENGTH) {
    return { ok: false, error: "invalid_code", message: INVALID_RESET_CODE_MSG };
  }
  if (String(newPassword || "").length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: "invalid_password", message: PASSWORD_MIN_LENGTH_MSG };
  }

  if (demoModeEnabled) {
    return confirmDemoResetCode({ email, code: normalizedCode, newPassword });
  }

  return apiConfirmAgentPasswordReset({
    email: normalizeEmail(email),
    code: normalizedCode,
    newPassword: String(newPassword),
  });
}
