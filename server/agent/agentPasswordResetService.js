import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  adminUpdateAgentPassword,
  getAgentByEmail,
  markAgentPasswordSetupComplete,
  provisionAuthUserForAgent,
} from "./agentAuthService.js";
import { getSupabaseAdmin, getSupabaseServiceKey } from "../knowledge/supabaseAdmin.js";
import { normalizeIsraeliPhone, sendInforuSms } from "../../api/send-schedule-sms.js";

/**
 * Two-step agent password reset (security phase 23).
 *
 * Step 1 (unauthenticated) — requestPasswordResetCode:
 *   generates a random 6-digit code, stores only an HMAC + expiry + attempt counter
 *   in public.agent_password_reset_codes, and SMSes the code. The agent's existing
 *   password is NOT touched, so this cannot be used to lock anyone out.
 *
 * Step 2 (unauthenticated, proves phone possession) — confirmPasswordResetByEmail:
 *   verifies the code (constant-time, max attempts, single use) and only then sets the
 *   password the agent chose.
 *
 * Responses never reveal whether an email belongs to an agent (no user enumeration).
 */

export const PASSWORD_RESET_TABLE = "agent_password_reset_codes";
export const PASSWORD_MIN_LENGTH = 12;
export const RESET_CODE_LENGTH = 6;
export const RESET_CODE_TTL_MS = 10 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

/** Minimum gap between two SMS codes for the same agent. */
const RESEND_COOLDOWN_MS = 60 * 1000;
/** Max codes sent to one agent per rolling hour (SMS-bombing guard). */
const MAX_CODES_PER_AGENT_PER_HOUR = 5;
/** Delete old rows opportunistically. */
const CODE_ROW_RETENTION_MS = 24 * 60 * 60 * 1000;
/** Pad unauthenticated request responses so known/unknown emails take similar time. */
const MIN_REQUEST_DURATION_MS = 900;

const GENERIC_RESET_OK_MSG =
  "אם האימייל רשום במערכת ויש לנציג טלפון מעודכן — נשלח קוד אימות ב-SMS (תקף ל-10 דקות). הסיסמה הנוכחית נשארת בתוקף עד להגדרת סיסמה חדשה.";
const GENERIC_FIRST_LOGIN_OK_MSG =
  "אם האימייל רשום במערכת ויש לנציג טלפון מעודכן — נשלח קוד אימות ב-SMS לכניסה ראשונה (תקף ל-10 דקות).";
const INVALID_CODE_MSG =
  "הקוד שגוי, שפג תוקפו או שמוצו מספר הניסיונות. בקש/י קוד חדש ונסה/י שוב.";
const PASSWORD_MIN_LENGTH_MSG = `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN_LENGTH} תווים`;
const RESET_UNAVAILABLE_MSG =
  "איפוס סיסמה אינו זמין כרגע (נדרש עדכון מסד הנתונים). פנה/י למנהל המערכת.";
const SMS_NOT_CONFIGURED_MSG = "שירות SMS לא מוגדר. פנה/י למנהל המערכת.";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function padDuration(startedAt, minMs = MIN_REQUEST_DURATION_MS) {
  const elapsed = Date.now() - startedAt;
  if (elapsed < minMs) await sleep(minMs - elapsed);
}

function getInforuConfig() {
  return {
    userName: String(process.env.INFORU_USERNAME || "").trim(),
    apiToken: String(process.env.INFORU_API_TOKEN || "").trim(),
    sender: String(process.env.INFORU_SENDER || "").trim(),
  };
}

function isSmsConfigured() {
  const { userName, apiToken, sender } = getInforuConfig();
  return Boolean(userName && apiToken && sender);
}

function getCodeHmacKey() {
  return (
    String(process.env.PASSWORD_RESET_CODE_SECRET || "").trim() ||
    getSupabaseServiceKey() ||
    ""
  );
}

/** CSPRNG 6-digit numeric code (leading zeros allowed). */
export function generateResetCode() {
  return String(randomInt(0, 10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, "0");
}

function hashResetCode({ agentId, salt, code }) {
  return createHmac("sha256", getCodeHmacKey())
    .update(`${agentId}:${salt}:${code}`)
    .digest("hex");
}

function constantTimeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "hex");
  const bufB = Buffer.from(String(b || ""), "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

export function buildResetCodeSmsMessage(code) {
  return `קוד אימות לאיפוס סיסמה: ${code}. תקף ל-10 דקות. אם לא ביקשת — התעלם/י מההודעה; הסיסמה שלך לא שונתה.`;
}

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = String(error.message || "").toLowerCase();
  return (
    msg.includes(PASSWORD_RESET_TABLE) &&
    (msg.includes("does not exist") || msg.includes("could not find") || msg.includes("schema cache"))
  );
}

class ResetStoreUnavailableError extends Error {
  constructor(cause) {
    super("password_reset_store_unavailable");
    this.cause = cause;
  }
}

function throwIfError(error, context) {
  if (!error) return;
  if (isMissingTableError(error)) throw new ResetStoreUnavailableError(error);
  const err = new Error(`${context}: ${error.message || error.code || "db_error"}`);
  err.cause = error;
  throw err;
}

function unavailableResult() {
  return { ok: false, error: "reset_unavailable", message: RESET_UNAVAILABLE_MSG };
}

/** Probe the codes table independently of the email (keeps responses non-enumerating). */
async function ensureResetStoreAvailable(supabase) {
  const { error } = await supabase.from(PASSWORD_RESET_TABLE).select("id").limit(1);
  throwIfError(error, "probe");
}

function isEligibleAgent(agent) {
  return Boolean(agent?.id && agent.active && !agent.blocked);
}

/**
 * Step 1 — send a one-time reset code by SMS. Never changes the current password.
 * @param {string} email
 * @param {{ purpose?: "reset" | "first_login", ip?: string | null }} [options]
 */
export async function requestPasswordResetCode(email, { purpose = "reset", ip = null } = {}) {
  const startedAt = Date.now();
  const okMessage = purpose === "first_login" ? GENERIC_FIRST_LOGIN_OK_MSG : GENERIC_RESET_OK_MSG;
  const genericOk = async () => {
    await padDuration(startedAt);
    return { ok: true, message: okMessage, codeLength: RESET_CODE_LENGTH };
  };

  const supabase = getSupabaseAdmin();
  if (!supabase || !getCodeHmacKey()) {
    return { ok: false, error: "not_configured", message: "השרת לא מוגדר לאיפוס סיסמה" };
  }
  // Config checks happen before the email lookup so they never leak account existence.
  if (!isSmsConfigured()) {
    return { ok: false, error: "sms_not_configured", message: SMS_NOT_CONFIGURED_MSG };
  }

  try {
    await ensureResetStoreAvailable(supabase);
  } catch (err) {
    if (err instanceof ResetStoreUnavailableError) {
      console.error("[agentPasswordResetService] table missing — apply supabase/security_phase23_password_reset_codes.sql");
      return unavailableResult();
    }
    throw err;
  }

  const normalized = normalizeEmail(email);
  if (!normalized) return genericOk();

  const agent = await getAgentByEmail(normalized);
  if (!isEligibleAgent(agent)) return genericOk();

  const phone = normalizeIsraeliPhone(agent.phone);
  if (!phone) {
    console.warn("[agentPasswordResetService] agent has no valid phone", agent.id);
    return genericOk();
  }

  try {
    const now = Date.now();

    // Opportunistic cleanup of this agent's stale rows.
    await supabase
      .from(PASSWORD_RESET_TABLE)
      .delete()
      .eq("agent_id", agent.id)
      .lt("created_at", new Date(now - CODE_ROW_RETENTION_MS).toISOString());

    const { data: recent, error: recentErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .select("id, created_at")
      .eq("agent_id", agent.id)
      .gte("created_at", new Date(now - 60 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(MAX_CODES_PER_AGENT_PER_HOUR + 1);
    throwIfError(recentErr, "recent_codes");

    const rows = recent || [];
    const lastAt = rows[0]?.created_at ? Date.parse(rows[0].created_at) : 0;
    if (
      rows.length >= MAX_CODES_PER_AGENT_PER_HOUR ||
      (lastAt && now - lastAt < RESEND_COOLDOWN_MS)
    ) {
      // Throttled — do not send another SMS, but keep the response identical.
      return genericOk();
    }

    // Invalidate any outstanding code: only the newest code is ever valid.
    const { error: invalidateErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .update({ consumed_at: new Date(now).toISOString() })
      .eq("agent_id", agent.id)
      .is("consumed_at", null);
    throwIfError(invalidateErr, "invalidate_codes");

    const code = generateResetCode();
    const salt = randomBytes(16).toString("hex");
    const { data: inserted, error: insertErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .insert({
        agent_id: agent.id,
        code_hash: hashResetCode({ agentId: agent.id, salt, code }),
        salt,
        purpose: purpose === "first_login" ? "first_login" : "reset",
        expires_at: new Date(now + RESET_CODE_TTL_MS).toISOString(),
        attempts: 0,
        max_attempts: RESET_CODE_MAX_ATTEMPTS,
        request_ip: ip ? String(ip).slice(0, 64) : null,
      })
      .select("id")
      .single();
    throwIfError(insertErr, "insert_code");

    const { userName, apiToken, sender } = getInforuConfig();
    const smsResult = await sendInforuSms({
      userName,
      apiToken,
      sender,
      to: phone,
      message: buildResetCodeSmsMessage(code),
    });

    if (!smsResult.ok) {
      console.warn("[agentPasswordResetService] SMS send failed", smsResult.message);
      if (inserted?.id) {
        await supabase.from(PASSWORD_RESET_TABLE).delete().eq("id", inserted.id);
      }
    }
  } catch (err) {
    if (err instanceof ResetStoreUnavailableError) return unavailableResult();
    console.warn("[agentPasswordResetService] request failed", err);
  }

  return genericOk();
}

/** Back-compat name used by api/agent-auth.js. */
export async function requestPasswordResetByEmail(email, options = {}) {
  return requestPasswordResetCode(email, { ...options, purpose: "reset" });
}

/**
 * כניסה ראשונה — same safe code flow (the code proves phone possession; the agent
 * then chooses a personal password). Indistinguishable responses for any email.
 */
export async function requestFirstLoginByEmail(email, options = {}) {
  return requestPasswordResetCode(email, { ...options, purpose: "first_login" });
}

function invalidCodeResult() {
  return { ok: false, error: "invalid_code", message: INVALID_CODE_MSG };
}

function mapPasswordUpdateError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  if (msg.includes("password") && (msg.includes("weak") || msg.includes("character") || msg.includes("short"))) {
    return {
      ok: false,
      error: "weak_password",
      message: "הסיסמה אינה עומדת במדיניות הסיסמאות. בחר/י סיסמה חזקה יותר.",
    };
  }
  if (msg.includes("same") && msg.includes("password")) {
    return {
      ok: false,
      error: "same_password",
      message: "הסיסמה החדשה זהה לקודמת. בחר/י סיסמה אחרת.",
    };
  }
  return {
    ok: false,
    error: "update_failed",
    message: "לא הצלחנו לעדכן סיסמה. נסה/י שוב או פנה/י למנהל.",
  };
}

/**
 * Step 2 — verify the SMS code and set the agent-chosen password.
 * @param {{ email: string, code: string, newPassword: string }} params
 */
export async function confirmPasswordResetByEmail({ email, code, newPassword } = {}) {
  const password = String(newPassword || "");
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: "invalid_password", message: PASSWORD_MIN_LENGTH_MSG };
  }
  if (password.length > 256) {
    return { ok: false, error: "invalid_password", message: "הסיסמה ארוכה מדי" };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase || !getCodeHmacKey()) {
    return { ok: false, error: "not_configured", message: "השרת לא מוגדר לאיפוס סיסמה" };
  }

  try {
    await ensureResetStoreAvailable(supabase);
  } catch (err) {
    if (err instanceof ResetStoreUnavailableError) return unavailableResult();
    throw err;
  }

  const normalizedCode = String(code || "").replace(/\D/g, "");
  if (normalizedCode.length !== RESET_CODE_LENGTH) return invalidCodeResult();

  const normalized = normalizeEmail(email);
  if (!normalized) return invalidCodeResult();

  const agent = await getAgentByEmail(normalized);
  if (!isEligibleAgent(agent)) return invalidCodeResult();

  let claimedId = null;
  try {
    const nowIso = new Date().toISOString();
    const { data: row, error: rowErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .select("id, code_hash, salt, expires_at, attempts, max_attempts")
      .eq("agent_id", agent.id)
      .is("consumed_at", null)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    throwIfError(rowErr, "load_code");
    if (!row) return invalidCodeResult();

    const attempts = Number(row.attempts) || 0;
    const maxAttempts = Number(row.max_attempts) || RESET_CODE_MAX_ATTEMPTS;
    if (attempts >= maxAttempts) return invalidCodeResult();

    // Count the attempt BEFORE comparing. Optimistic concurrency on `attempts` guarantees
    // at most max_attempts comparisons even under parallel requests.
    const { data: bumped, error: bumpErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .update({ attempts: attempts + 1 })
      .eq("id", row.id)
      .eq("attempts", attempts)
      .is("consumed_at", null)
      .select("id");
    throwIfError(bumpErr, "bump_attempts");
    if (!bumped?.length) return invalidCodeResult();

    const candidate = hashResetCode({ agentId: agent.id, salt: row.salt, code: normalizedCode });
    if (!constantTimeHexEqual(candidate, row.code_hash)) {
      return invalidCodeResult();
    }

    // Single use: claim the code atomically before changing the password.
    const { data: claimed, error: claimErr } = await supabase
      .from(PASSWORD_RESET_TABLE)
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", row.id)
      .is("consumed_at", null)
      .select("id");
    throwIfError(claimErr, "consume_code");
    if (!claimed?.length) return invalidCodeResult();
    claimedId = row.id;
  } catch (err) {
    if (err instanceof ResetStoreUnavailableError) return unavailableResult();
    throw err;
  }

  try {
    const provisioned = await provisionAuthUserForAgent(agent, password);
    await adminUpdateAgentPassword(provisioned.authUserId, password);
    await markAgentPasswordSetupComplete(agent.id);
  } catch (err) {
    console.warn("[agentPasswordResetService] password update failed", err?.message || err);
    // Release the claim so the agent can retry with a different password (attempts still count).
    await supabase
      .from(PASSWORD_RESET_TABLE)
      .update({ consumed_at: null })
      .eq("id", claimedId);
    return mapPasswordUpdateError(err);
  }

  // Burn every other outstanding code for this agent.
  await supabase
    .from(PASSWORD_RESET_TABLE)
    .update({ consumed_at: new Date().toISOString() })
    .eq("agent_id", agent.id)
    .is("consumed_at", null);

  return {
    ok: true,
    agentId: agent.id,
    message: "הסיסמה עודכנה בהצלחה.",
  };
}
