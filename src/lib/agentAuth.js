import { supabase, supabaseConfigured } from "@/api/supabase";
import { demoModeEnabled } from "@/api/demoClient";
import { dataClient } from "@/api/client";
import {
  findDemoUserByEmail,
  findDemoUserByEmailAny,
  listAllDemoAppUsers,
  setDemoUserPassword,
  verifyDemoUserPassword,
} from "@/lib/appUsersStore";
import { getAgentNamesList } from "@/constants/scheduling";
import {
  confirmAgentPasswordResetCode,
  requestAgentPasswordResetCode,
} from "@/lib/agentPasswordReset";
import {
  apiCompleteAgentPasswordSetup,
  apiSyncAgentAuth,
  clearBearerTokenCache,
  primeBearerToken,
} from "@/lib/agentAuthClient";
import {
  clearSensitiveClientStorage,
  getAgentSessionStorage,
  readJson,
  removeKey,
  writeJson,
} from "@/lib/browserStoragePolicy";
import { normalizeCrmRole } from "@/lib/crmRoles";
import { workforceDemoEnabled } from "@/constants/edition";

export const AGENT_SESSION_KEY = "smart-break-agent-session-v1";
export const INVALID_CREDENTIALS_MSG = "אימייל או סיסמה שגויים";
export const INVALID_TEMP_PASSWORD_MSG =
  "הסיסמה הזמנית שגויה או שפג תוקפה. ודא/י שהזנת את כל הספרות מ-SMS (12 ספרות), או בקש/י SMS חדש.";
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MIN_LENGTH_MSG = "הסיסמה חייבת להכיל לפחות 12 תווים";
export const AGENT_AUTH_TIMEOUT_MSG =
  "החיבור לשרת ארך זמן רב מדי — בדוק חיבור אינטרנט ואת הגדרות Supabase ב-Vercel";

const AGENT_PROFILE_COLUMNS =
  "id,email,display_name,auth_user_id,active,blocked,needs_password_setup,deleted_at,phone,modules,is_admin,crm_role";

/**
 * Legacy anon SELECT grant (security_phase0a/1). Only used as a pre-migration fallback:
 * security_phase24 drops the anon policy; pre-login code uses the agent_login_hint RPC.
 */
const AGENT_ANON_LOGIN_COLUMNS =
  "id,email,display_name,auth_user_id,active,blocked,needs_password_setup,deleted_at,phone,modules";

const SESSION_VALIDATION_CACHE_MS = 45 * 1000;
let sessionValidationPromise = null;
let sessionValidationStartedAt = 0;
let agentBootstrapPromise = null;

export function invalidateAgentSessionValidationCache() {
  sessionValidationPromise = null;
  sessionValidationStartedAt = 0;
  agentBootstrapPromise = null;
}

function withAuthTimeout(promise, ms = 15000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error("agent_auth_timeout")), ms);
    }),
  ]);
}

function mapAuthTimeoutError(err) {
  if (String(err?.message || err) === "agent_auth_timeout") {
    return { ok: false, message: AGENT_AUTH_TIMEOUT_MSG };
  }
  return null;
}

/** HTML5 minLength shows English in many browsers; override with Hebrew. */
export function passwordMinLengthInputProps() {
  return {
    minLength: PASSWORD_MIN_LENGTH,
    onInvalid: (e) => {
      if (e.target.validity.tooShort) {
        e.target.setCustomValidity(PASSWORD_MIN_LENGTH_MSG);
      }
    },
    onInput: (e) => {
      e.target.setCustomValidity("");
    },
  };
}

function mapPasswordAuthError(message) {
  if (!message) return PASSWORD_MIN_LENGTH_MSG;
  const lower = String(message).toLowerCase();
  if (
    lower.includes("12") &&
    (lower.includes("character") || lower.includes("password") || lower.includes("weak"))
  ) {
    return PASSWORD_MIN_LENGTH_MSG;
  }
  if (
    lower.includes("6") &&
    (lower.includes("character") || lower.includes("password") || lower.includes("weak"))
  ) {
    return PASSWORD_MIN_LENGTH_MSG;
  }
  if (lower.includes("invalid") && lower.includes("credentials")) {
    return INVALID_CREDENTIALS_MSG;
  }
  return message;
}

function isInvalidCredentialsError(error) {
  const msg = String(error?.message || error || "").toLowerCase();
  return (
    msg.includes("invalid login credentials") ||
    msg.includes("invalid_credentials") ||
    (msg.includes("invalid") && msg.includes("credential"))
  );
}

function coerceStoredModules(modules) {
  if (modules === undefined || modules === null) return null;
  if (!Array.isArray(modules)) return null;
  return modules;
}

function mapSupabaseAgent(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email || "",
    displayName: row.display_name,
    authUserId: row.auth_user_id,
    needsPasswordSetup: row.needs_password_setup === true,
    phone: row.phone || "",
    active: row.active !== false && !row.deleted_at,
    blocked: row.blocked === true,
    isAdmin: row.is_admin === true,
    crmRole: normalizeCrmRole(row.crm_role),
    modules: coerceStoredModules(row.modules),
  };
}

function mapDemoAgent(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.name,
    needsPasswordSetup: user.needsPasswordSetup === true,
    hasStoredPassword: Boolean(user.password),
    phone: user.phone || "",
    active: user.active !== false,
    blocked: user.blocked === true,
    isAdmin: user.isAdmin === true,
    crmRole: normalizeCrmRole(user.crmRole),
    modules: coerceStoredModules(user.modules),
  };
}

function sessionFromAgent(agent) {
  const normalizedEmail = String(agent.email || "").trim().toLowerCase();
  const displayName =
    String(agent.displayName || "").trim() ||
    (normalizedEmail ? normalizedEmail.split("@")[0] : "");
  return {
    userId: agent.id,
    email: normalizedEmail,
    displayName,
    modules: coerceStoredModules(agent.modules),
    needsPasswordSetup: agent.needsPasswordSetup === true,
    isAdmin: agent.isAdmin === true,
    crmRole: normalizeCrmRole(agent.crmRole),
    ...(agent.authUserId ? { authUserId: agent.authUserId } : {}),
  };
}

async function getSupabaseAuthUserId() {
  if (!supabase || demoModeEnabled) return null;
  try {
    const { data: { session: authSession } } = await withAuthTimeout(supabase.auth.getSession());
    if (authSession?.access_token) {
      primeBearerToken(authSession.access_token);
    }
    return authSession?.user?.id || null;
  } catch {
    return null;
  }
}

/** DB link may lag after login; always require an active Supabase Auth session. */
function resolveEffectiveAuthUserId(session, agent, supabaseAuthUserId) {
  if (!supabaseAuthUserId) return null;
  if (agent?.authUserId) {
    return agent.authUserId === supabaseAuthUserId ? agent.authUserId : null;
  }
  if (!session?.authUserId) return null;
  return session.authUserId === supabaseAuthUserId ? session.authUserId : null;
}

function scheduleAgentAuthLinkSync() {
  if (demoModeEnabled || !supabase) return;
  void apiSyncAgentAuth().catch((err) => {
    console.warn("[agentAuth] sync_auth failed", err);
  });
}

export function canAgentAuthenticate(agent) {
  return Boolean(agent?.active && !agent?.blocked);
}

/** כניסה ישנה לפי שם בלבד — ללא אימייל/מזהה משתמש */
export function isLegacyAgentSession(session) {
  if (!session?.displayName) return false;
  return !session.email || !session.userId;
}

async function resolveSupabaseAgentById(id) {
  if (!id || !supabase) return null;
  try {
    const { data, error } = await withAuthTimeout(
      supabase.from("agents").select(AGENT_PROFILE_COLUMNS).eq("id", id).maybeSingle()
    );
    if (error) {
      console.warn("[agentAuth] resolveSupabaseAgentById failed", error);
      return null;
    }
    return mapSupabaseAgent(data);
  } catch (err) {
    console.warn("[agentAuth] resolveSupabaseAgentById failed", err);
    return null;
  }
}

async function resolveSupabaseAgentByDisplayName(displayName) {
  const normalized = String(displayName || "").trim();
  if (!normalized || !supabase) return null;
  try {
    const { data, error } = await withAuthTimeout(
      supabase
        .from("agents")
        .select(AGENT_PROFILE_COLUMNS)
        .eq("display_name", normalized)
        .limit(1)
        .maybeSingle()
    );
    if (error) {
      console.warn("[agentAuth] resolveSupabaseAgentByDisplayName failed", error);
      return null;
    }
    return mapSupabaseAgent(data);
  } catch (err) {
    console.warn("[agentAuth] resolveSupabaseAgentByDisplayName failed", err);
    return null;
  }
}

/** מחזיר רשומת נציג לפי הסשן הפעיל */
export async function resolveAgentForSession(session) {
  if (!session) return null;

  if (session.email) {
    return resolveAgentByEmail(session.email);
  }

  if (session.userId) {
    if (demoModeEnabled) {
      const user = listAllDemoAppUsers().find((u) => u.id === session.userId);
      return mapDemoAgent(user);
    }
    return resolveSupabaseAgentById(session.userId);
  }

  if (session.displayName) {
    if (demoModeEnabled) {
      const user = listAllDemoAppUsers().find(
        (u) => String(u.name || "").trim() === String(session.displayName).trim()
      );
      return mapDemoAgent(user);
    }
    return resolveSupabaseAgentByDisplayName(session.displayName);
  }

  return null;
}

/**
 * בודק שהסשן תקף (סיסמה הוגדרה, לא חסום) — אחרת מנתק.
 * מחזיר null אם אין סשן או שנותק.
 */
async function refreshSupabaseSessionIfNeeded() {
  if (demoModeEnabled || !supabase) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.expires_at) return;
    const refreshThresholdMs = 5 * 60 * 1000;
    if (session.expires_at * 1000 - Date.now() < refreshThresholdMs) {
      await supabase.auth.refreshSession();
    }
  } catch {
    /* ignore transient refresh errors */
  }
}

async function validateAndRefreshAgentSessionImpl() {
  await refreshSupabaseSessionIfNeeded();

  const session = getAgentSession();
  if (!session?.email || !session?.userId) return null;

  if (isLegacyAgentSession(session)) {
    await agentLogout();
    return null;
  }

  const [agent, supabaseAuthUserId] = await Promise.all([
    resolveAgentForSession(session),
    demoModeEnabled ? Promise.resolve(null) : getSupabaseAuthUserId(),
  ]);

  if (!demoModeEnabled && !supabaseAuthUserId) {
    await agentLogout();
    return null;
  }

  if (!agent) {
    // Demo store is local/synchronous — a missing user means it was removed, not a timeout.
    if (demoModeEnabled) {
      await agentLogout();
      return null;
    }
    // Transient backend/read timeout — keep session only with a matching Supabase JWT.
    if (supabaseAuthUserId && session.authUserId === supabaseAuthUserId) {
      return session;
    }
    await agentLogout();
    return null;
  }
  if (!canAgentAuthenticate(agent)) {
    await agentLogout();
    return null;
  }
  const effectiveAuthUserId = demoModeEnabled
    ? agent.authUserId || session.authUserId
    : resolveEffectiveAuthUserId(session, agent, supabaseAuthUserId);

  if (!demoModeEnabled && !effectiveAuthUserId) {
    await agentLogout();
    return null;
  }

  if (agent.needsPasswordSetup) {
    // Client may have cleared the flag before the agents row replicates.
    if (session.needsPasswordSetup === false) {
      return session;
    }
    clearAgentSession();
    return null;
  }

  if (!demoModeEnabled && !agent.authUserId && effectiveAuthUserId) {
    scheduleAgentAuthLinkSync();
  }

  const refreshed = sessionFromAgent({
    ...agent,
    authUserId: effectiveAuthUserId || session.authUserId,
  });

  const modulesChanged =
    JSON.stringify(refreshed.modules || []) !== JSON.stringify(session.modules || []);
  const profileChanged =
    refreshed.displayName !== session.displayName ||
    refreshed.email !== session.email ||
    refreshed.isAdmin !== session.isAdmin ||
    refreshed.crmRole !== session.crmRole;

  if (modulesChanged || profileChanged) {
    setAgentSession(refreshed);
    return refreshed;
  }

  return session;
}

/** Deduplicates validation within a short TTL (focus, multiple hook mounts). */
export async function validateAndRefreshAgentSession({ force = false } = {}) {
  const now = Date.now();
  if (
    !force &&
    sessionValidationPromise &&
    now - sessionValidationStartedAt < SESSION_VALIDATION_CACHE_MS
  ) {
    return sessionValidationPromise;
  }

  sessionValidationStartedAt = now;
  sessionValidationPromise = validateAndRefreshAgentSessionImpl().catch((err) => {
    sessionValidationPromise = null;
    sessionValidationStartedAt = 0;
    throw err;
  });
  return sessionValidationPromise;
}

/** Single restore + validate pass for app bootstrap (deduped across callers). */
export async function bootstrapAgentSession({ force = false } = {}) {
  if (!force && agentBootstrapPromise) {
    return agentBootstrapPromise;
  }

  agentBootstrapPromise = (async () => {
    try {
      await restoreSupabaseAgentSession();
      return await validateAndRefreshAgentSession({ force: true });
    } finally {
      agentBootstrapPromise = null;
    }
  })();

  return agentBootstrapPromise;
}

export function getAgentSession() {
  if (typeof window === "undefined") return null;
  return readJson(getAgentSessionStorage(), AGENT_SESSION_KEY);
}

export function setAgentSession(session) {
  invalidateAgentSessionValidationCache();
  writeJson(getAgentSessionStorage(), AGENT_SESSION_KEY, session);
  window.dispatchEvent(new CustomEvent("agent-session-changed"));
}

export function clearAgentSession() {
  invalidateAgentSessionValidationCache();
  // Drop the cached JWT so the next user on this browser never reuses it.
  clearBearerTokenCache();
  removeKey(getAgentSessionStorage(), AGENT_SESSION_KEY);
  if (typeof window !== "undefined") {
    window.localStorage.removeItem("agent_name");
  }
  window.dispatchEvent(new CustomEvent("agent-session-changed"));
}

/** Dev/demo: clear persisted agent login so the login screen shows again. */
export const clearLogout = clearAgentSession;

/** Escape LIKE/ILIKE wildcards so user input is matched literally. */
function escapeLikePattern(value) {
  return String(value || "").replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Pre-login hint: does this email belong to an active agent who still has to set a
 * password (→ suggest «כניסה ראשונה»)? Returns false for unknown emails, so it reveals
 * nothing else (no phone/email/flags of other agents).
 *
 * Uses the SECURITY DEFINER RPC from security_phase24. Before that migration is applied
 * the RPC does not exist and we fall back to the legacy anon table read.
 */
async function fetchAgentNeedsFirstLoginHint(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !supabase) return false;

  try {
    const { data, error } = await withAuthTimeout(
      supabase.rpc("agent_login_hint", { p_email: normalized })
    );
    if (!error) {
      const value = Array.isArray(data) ? data[0] : data;
      if (value && typeof value === "object") {
        return value.needs_first_login === true;
      }
      return value === true;
    }
    if (!isMissingRpcError(error)) {
      console.warn("[agentAuth] agent_login_hint failed", error);
      return false;
    }
  } catch (err) {
    console.warn("[agentAuth] agent_login_hint failed", err);
    return false;
  }

  // Pre-migration fallback (anon_read_active_agents_login still present).
  const legacy = await resolveSupabaseAgentByEmail(normalized);
  return Boolean(legacy && canAgentAuthenticate(legacy) && legacy.needsPasswordSetup);
}

function isMissingRpcError(error) {
  const code = String(error?.code || "");
  if (code === "PGRST202" || code === "42883") return true;
  const msg = String(error?.message || "").toLowerCase();
  return msg.includes("could not find the function") || msg.includes("agent_login_hint");
}

async function resolveSupabaseAgentByEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !supabase) return null;

  try {
    const columns = await agentProfileSelectColumns();
    const { data, error } = await withAuthTimeout(
      supabase
        .from("agents")
        .select(columns)
        .ilike("email", escapeLikePattern(normalized))
        .limit(1)
        .maybeSingle()
    );
    if (error) {
      console.warn("[agentAuth] resolveSupabaseAgentByEmail failed", error);
      return null;
    }
    return mapSupabaseAgent(data);
  } catch (err) {
    console.warn("[agentAuth] resolveSupabaseAgentByEmail failed", err);
    return null;
  }
}

/** נציג עם אימייל אמיתי (לא placeholder) — לכניסה בהיברידי */
export function agentHasEmailLogin(agent) {
  const email = String(agent?.email || "").trim().toLowerCase();
  return Boolean(email) && !email.endsWith("@pending.local");
}

/** מחזיר רשומה לפי אימייל (כולל חסום/מחוק) */
export async function resolveAgentByEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return null;

  if (demoModeEnabled) {
    return mapDemoAgent(findDemoUserByEmailAny(normalized));
  }
  return resolveSupabaseAgentByEmail(normalized);
}

export async function lookupAgentByEmail(email) {
  const agent = await resolveAgentByEmail(email);
  return canAgentAuthenticate(agent) ? agent : null;
}

function credentialsError() {
  return { ok: false, error: "invalid_credentials", message: INVALID_CREDENTIALS_MSG };
}

/** כניסת נציג בפרודקשן — בחירת שם בלבד (ללא אימייל) */
export function agentLoginByDisplayName(displayName) {
  const name = String(displayName || "").trim();
  const allowed = getAgentNamesList();
  if (!name || !allowed.includes(name)) {
    return { ok: false, message: "יש לבחור שם מהרשימה" };
  }
  const session = { displayName: name };
  setAgentSession(session);
  return { ok: true, session };
}

export function agentHasPendingPasswordReset(agent) {
  if (demoModeEnabled) {
    return Boolean(agent?.needsPasswordSetup && agent?.hasStoredPassword);
  }
  return Boolean(agent?.needsPasswordSetup);
}

function invalidTempPasswordError() {
  return { ok: false, error: "invalid_temp_password", message: INVALID_TEMP_PASSWORD_MSG };
}

/** 12-digit SMS codes — strip spaces/dashes so paste from SMS still matches Auth password */
function normalizeTemporaryPasswordInput(password) {
  return String(password || "").replace(/\D/g, "");
}

async function agentProfileSelectColumns() {
  if (!supabase || demoModeEnabled) return AGENT_PROFILE_COLUMNS;
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.user ? AGENT_PROFILE_COLUMNS : AGENT_ANON_LOGIN_COLUMNS;
  } catch {
    return AGENT_ANON_LOGIN_COLUMNS;
  }
}

export async function agentVerifyTemporaryPassword(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const tempPassword = normalizeTemporaryPasswordInput(password);
  if (tempPassword.length < PASSWORD_MIN_LENGTH) {
    return invalidTempPasswordError();
  }

  if (demoModeEnabled) {
    const agent = await resolveAgentByEmail(normalizedEmail);
    if (!canAgentAuthenticate(agent)) {
      return invalidTempPasswordError();
    }
    const user = findDemoUserByEmailAny(normalizedEmail);
    if (!verifyDemoUserPassword(user, tempPassword)) {
      return invalidTempPasswordError();
    }
    return { ok: true };
  }

  if (!supabase) return invalidTempPasswordError();

  try {
    const { error } = await withAuthTimeout(
      supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: tempPassword,
      })
    );
    if (error) {
      if (isInvalidCredentialsError(error)) return invalidTempPasswordError();
      return { ok: false, message: mapPasswordAuthError(error.message) };
    }

    const refreshedAgent = await resolveSupabaseAgentByEmail(normalizedEmail);
    if (!refreshedAgent || !canAgentAuthenticate(refreshedAgent)) {
      await supabase.auth.signOut();
      return invalidTempPasswordError();
    }

    if (!refreshedAgent.needsPasswordSetup) {
      await supabase.auth.signOut();
      return {
        ok: false,
        message: "החשבון כבר הופעל. התחבר/י עם הסיסמה שבחרת.",
      };
    }

    return { ok: true };
  } catch (err) {
    return mapAuthTimeoutError(err) || invalidTempPasswordError();
  }
}

export async function agentLoginWithPassword(email, password) {
  if (demoModeEnabled) {
    const agent = await resolveAgentByEmail(email);
    if (!canAgentAuthenticate(agent)) {
      return credentialsError();
    }
    if (agent.needsPasswordSetup) {
      if (agentHasPendingPasswordReset(agent)) {
        return { ok: false, error: "needs_temp_password", agent };
      }
      return { ok: false, error: "needs_password_setup", agent };
    }
    const user = findDemoUserByEmail(email);
    if (!verifyDemoUserPassword(user, password)) {
      return credentialsError();
    }
    const session = sessionFromAgent(mapDemoAgent(user));
    setAgentSession(session);
    return { ok: true, session };
  }

  if (!supabase) return credentialsError();

  const normalizedEmail = String(email).trim().toLowerCase();
  let data;
  try {
    const result = await withAuthTimeout(
      supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: String(password),
      })
    );
    data = result.data;
    if (result.error) {
      if (isInvalidCredentialsError(result.error)) {
        // Pre-login: never read the agents table as anon — minimal RPC hint only.
        const needsFirstLogin = await fetchAgentNeedsFirstLoginHint(normalizedEmail);
        if (needsFirstLogin) {
          return {
            ok: false,
            error: "needs_first_login",
            message: "זו כניסה ראשונה? לחץ «כניסה ראשונה» לקבלת קוד אימות ב-SMS.",
          };
        }
        return credentialsError();
      }
      return { ok: false, message: mapPasswordAuthError(result.error.message) };
    }
  } catch (err) {
    return mapAuthTimeoutError(err) || credentialsError();
  }

  const authUserId = data?.user?.id;
  if (data?.session?.access_token) {
    primeBearerToken(data.session.access_token);
  }
  const refreshedAgent = (await resolveSupabaseAgentByEmail(normalizedEmail)) || null;

  if (!refreshedAgent || !canAgentAuthenticate(refreshedAgent)) {
    await supabase.auth.signOut();
    return credentialsError();
  }

  if (refreshedAgent.needsPasswordSetup) {
    return { ok: false, error: "needs_password_setup", agent: refreshedAgent };
  }

  const session = sessionFromAgent({
    ...refreshedAgent,
    authUserId: authUserId || refreshedAgent.authUserId,
  });
  setAgentSession(session);
  scheduleAgentAuthLinkSync();
  return { ok: true, session };
}

export async function agentSetupPassword(email, password) {
  if (String(password).length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: PASSWORD_MIN_LENGTH_MSG };
  }

  const agent = await resolveAgentByEmail(email);
  if (!canAgentAuthenticate(agent)) {
    return credentialsError();
  }

  if (demoModeEnabled) {
    const updated = setDemoUserPassword(agent.id, password);
    const session = sessionFromAgent(mapDemoAgent(updated));
    setAgentSession(session);
    return { ok: true, session };
  }

  if (!supabase) {
    return { ok: false, message: "Supabase לא מוגדר" };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.user) {
    return { ok: false, message: "נדרשת התחברות לפני הגדרת סיסמה" };
  }

  const { data: updateData, error: updateError } = await supabase.auth.updateUser({
    password: String(password),
  });
  if (updateError) {
    return { ok: false, message: mapPasswordAuthError(updateError.message) };
  }

  let accessToken = updateData?.session?.access_token || null;
  if (!accessToken) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    accessToken = refreshed?.session?.access_token || null;
  }
  if (!accessToken) {
    const { data: latest } = await supabase.auth.getSession();
    accessToken = latest?.session?.access_token || null;
  }
  if (!accessToken) {
    return { ok: false, message: "נדרשת התחברות לפני הגדרת סיסמה" };
  }

  const complete = await apiCompleteAgentPasswordSetup(accessToken);
  if (!complete.ok) {
    return { ok: false, message: complete.message || "לא הצלחנו לסיים הגדרת סיסמה" };
  }

  const authUserId = updateData?.user?.id || sessionData.session.user.id || agent.authUserId;
  const refreshedAgent = (await resolveAgentByEmail(email)) || agent;
  const session = sessionFromAgent({
    ...refreshedAgent,
    authUserId,
    needsPasswordSetup: false,
  });
  setAgentSession(session);
  scheduleAgentAuthLinkSync();
  return { ok: true, session };
}

/**
 * איפוס סיסמה — שלב 1: שליחת קוד חד-פעמי ב-SMS. הסיסמה הקיימת נשארת בתוקף.
 * Production: the server resolves the agent (no anon reads, no user enumeration).
 */
export async function agentRequestPasswordReset(email) {
  if (demoModeEnabled) {
    const agent = await resolveAgentByEmail(email);
    return requestAgentPasswordResetCode({ email, agent, purpose: "reset" });
  }
  return requestAgentPasswordResetCode({ email, purpose: "reset" });
}

/** כניסה ראשונה — אותו תהליך קוד SMS; הנציג בוחר סיסמה אישית בשלב 2. */
export async function agentRequestFirstLogin(email) {
  if (demoModeEnabled) {
    const agent = await resolveAgentByEmail(email);
    return requestAgentPasswordResetCode({ email, agent, purpose: "first_login" });
  }
  return requestAgentPasswordResetCode({ email, purpose: "first_login" });
}

/**
 * איפוס סיסמה — שלב 2: אימות הקוד, הגדרת הסיסמה החדשה, ואז כניסה רגילה.
 */
export async function agentConfirmPasswordReset(email, code, newPassword) {
  const confirmed = await confirmAgentPasswordResetCode({ email, code, newPassword });
  if (!confirmed.ok) return confirmed;

  const login = await agentLoginWithPassword(email, newPassword);
  if (!login.ok) {
    return {
      ok: false,
      passwordUpdated: true,
      message: "הסיסמה עודכנה. התחבר/י עם הסיסמה החדשה.",
    };
  }
  return login;
}

export async function agentLogout() {
  clearAgentSession();
  clearSensitiveClientStorage();
  if (!workforceDemoEnabled) {
    try {
      const { disconnectSip } = await import("@/lib/telephonyProvider");
      await disconnectSip();
    } catch {
      /* telephony optional */
    }
  }
  if (!demoModeEnabled && supabase) {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn("[agentAuth] signOut failed", err);
    }
  }
  clearBearerTokenCache();
}

export async function restoreSupabaseAgentSession() {
  if (demoModeEnabled || !supabase) return getAgentSession();

  const existing = getAgentSession();
  const { data: { session: authSession } } = await supabase.auth.getSession();
  if (authSession?.access_token) {
    primeBearerToken(authSession.access_token);
  }
  if (!authSession?.user) {
    if (existing) clearAgentSession();
    return null;
  }

  // Require an existing app session before restoring from Supabase JWT.
  // Prevents silent auto-login on the login form (e.g. leftover JWT after tab close
  // or during first-login temp-password / setup flows).
  if (!existing?.email || !existing?.userId) {
    return null;
  }

  const email = authSession.user.email;
  const agent = await lookupAgentByEmail(email);
  if (!agent) {
    // Keep an existing local session when profile lookup temporarily fails.
    if (existing?.email && existing?.userId && existing?.authUserId === authSession.user.id) {
      return existing;
    }
    return null;
  }
  if (!canAgentAuthenticate(agent)) {
    await supabase.auth.signOut();
    clearAgentSession();
    return null;
  }

  if (agent.needsPasswordSetup) {
    clearAgentSession();
    return null;
  }

  if (existing?.authUserId === authSession.user.id) {
    return existing;
  }

  const session = sessionFromAgent({ ...agent, authUserId: authSession.user.id });
  setAgentSession(session);
  return session;
}

export async function completePasswordReset(newPassword) {
  if (!supabase) return { ok: false, message: "Supabase לא מוגדר" };
  if (String(newPassword).length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: PASSWORD_MIN_LENGTH_MSG };
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, message: mapPasswordAuthError(error.message) };
  return { ok: true, message: "הסיסמה עודכנה. אפשר להתחבר." };
}
