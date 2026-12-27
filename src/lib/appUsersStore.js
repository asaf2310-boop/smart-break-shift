import { demoModeEnabled } from "@/api/demoMode";
import { DEFAULT_AGENT_MODULES } from "@/constants/agentModules";
import { workforceDemoEnabled } from "@/constants/edition";
import { WORKFORCE_SEED_USERS } from "@/lib/workforceSeed";
import { CRM_ROLES, normalizeCrmRole } from "@/lib/crmRoles";

/** The workforce demo keeps its own keys: older visitors must not see the previous roster. */
export const APP_USERS_STORAGE_KEY = workforceDemoEnabled
  ? "aic-workforce-demo-users-v1"
  : "app-users-v1";

const FULL_DEMO_SEED_USERS = [
  { id: "user_demo_01", email: "agent01@demo.local", name: "נציג 01", active: true, blocked: false, needsPasswordSetup: true, password: null, isAdmin: true, crmRole: CRM_ROLES.MANAGER, modules: [...DEFAULT_AGENT_MODULES] },
  { id: "user_demo_02", email: "agent02@demo.local", name: "נציג 02", active: true, blocked: false, needsPasswordSetup: true, password: null, isAdmin: false, crmRole: CRM_ROLES.AGENT, modules: [...DEFAULT_AGENT_MODULES] },
  { id: "user_demo_03", email: "agent03@demo.local", name: "נציג 03", active: true, blocked: false, needsPasswordSetup: true, password: null, isAdmin: false, crmRole: CRM_ROLES.USER, modules: [...DEFAULT_AGENT_MODULES] },
  { id: "user_demo_04", email: "agent04@demo.local", name: "נציג 04", active: true, blocked: false, needsPasswordSetup: true, password: null, isAdmin: false, crmRole: CRM_ROLES.NONE, modules: [...DEFAULT_AGENT_MODULES] },
  { id: "user_demo_05", email: "agent05@demo.local", name: "נציג 05", active: true, blocked: false, needsPasswordSetup: true, password: null, isAdmin: false, crmRole: CRM_ROLES.NONE, modules: [...DEFAULT_AGENT_MODULES] },
];

/**
 * Fixed test accounts for client demos / the Android demo APK (demo mode only —
 * data lives in the browser's localStorage, never in Supabase).
 */
export const DEMO_TEST_ACCOUNTS = workforceDemoEnabled ? [] : [
  // demo.allincenter.co.il client demo (the subdomain has no MX: nothing is ever emailed).
  { id: "user_aic_demo_admin", email: "admin@demo.allincenter.co.il", name: "מנהל דמו", active: true, blocked: false, needsPasswordSetup: false, password: "Demo-Admin-2026", isAdmin: true, crmRole: CRM_ROLES.MANAGER, modules: [...DEFAULT_AGENT_MODULES] },
  { id: "user_aic_demo_agent", email: "agent@demo.allincenter.co.il", name: "נציג דמו", active: true, blocked: false, needsPasswordSetup: false, password: "Demo-Agent-2026", isAdmin: false, crmRole: CRM_ROLES.AGENT, modules: [...DEFAULT_AGENT_MODULES] },
];

const DEMO_SEED_USERS = workforceDemoEnabled
  ? WORKFORCE_SEED_USERS.map((u) => ({
      active: true,
      blocked: false,
      needsPasswordSetup: false,
      password: null,
      crmRole: CRM_ROLES.NONE,
      modules: [...DEFAULT_AGENT_MODULES],
      ...u,
    }))
  : [...DEMO_TEST_ACCOUNTS, ...FULL_DEMO_SEED_USERS];

function makeId() {
  return `user_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function isNotDeleted(user) {
  return user.active !== false;
}

function canLogin(user) {
  return isNotDeleted(user) && user.blocked !== true;
}

function readRawUsers() {
  if (!demoModeEnabled || typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(APP_USERS_STORAGE_KEY);
    if (raw) {
      const users = JSON.parse(raw);
      // Older demo data may predate the fixed test accounts — add them once.
      const missing = DEMO_TEST_ACCOUNTS.filter((t) => !users.some((u) => u.id === t.id));
      if (missing.length) {
        users.unshift(...missing.map((u) => ({ ...u })));
        localStorage.setItem(APP_USERS_STORAGE_KEY, JSON.stringify(users));
      }
      return users.map((u) => ({
        blocked: false,
        isAdmin: false,
        crmRole: CRM_ROLES.NONE,
        ...u,
        crmRole: normalizeCrmRole(u.crmRole),
        modules: Array.isArray(u.modules) ? u.modules : [...DEFAULT_AGENT_MODULES],
      }));
    }
  } catch {
    // ignore
  }
  const seed = DEMO_SEED_USERS.map((u) => ({ ...u }));
  localStorage.setItem(APP_USERS_STORAGE_KEY, JSON.stringify(seed));
  return seed;
}

function writeRawUsers(users) {
  localStorage.setItem(APP_USERS_STORAGE_KEY, JSON.stringify(users));
  window.dispatchEvent(new CustomEvent("app-users-changed"));
}

/** נציגים פעילים לרשימות שיבוץ (לא חסומים, לא נמחקו) */
export function listDemoAppUsers() {
  return readRawUsers().filter((u) => canLogin(u));
}

/** ניהול מנהל — רק רשומות שלא נמחקו */
export function listAllDemoAppUsers() {
  return readRawUsers().filter(isNotDeleted);
}

/** כניסה — מחזיר רשומה גם אם חסומה/נמחקה (לבדיקת הרשאה) */
export function findDemoUserByEmailAny(email) {
  const normalized = normalizeEmail(email);
  const matches = readRawUsers().filter((u) => normalizeEmail(u.email) === normalized);
  // Email may be reused after a soft delete — prefer the live record.
  return matches.find(isNotDeleted) || matches[0] || null;
}

export function findDemoUserByEmail(email) {
  const user = findDemoUserByEmailAny(email);
  return user && canLogin(user) ? user : null;
}

export function findDemoUserById(id) {
  const user = readRawUsers().find((u) => u.id === id);
  return user && isNotDeleted(user) ? user : null;
}

export function createDemoAppUser({ email, name, phone }) {
  const users = readRawUsers();
  const normalized = normalizeEmail(email);
  if (users.some((u) => normalizeEmail(u.email) === normalized && isNotDeleted(u))) {
    throw new Error("email_exists");
  }
  const user = {
    id: makeId(),
    email: normalized,
    name: String(name || "").trim(),
    active: true,
    blocked: false,
    needsPasswordSetup: true,
    password: null,
    modules: [...DEFAULT_AGENT_MODULES],
    phone: phone || null,
  };
  users.push(user);
  writeRawUsers(users);
  return user;
}

export function updateDemoAppUser(id, { email, name, phone, active, blocked, modules, crmRole }) {
  const users = readRawUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index < 0) throw new Error("not_found");
  const normalized = email !== undefined ? normalizeEmail(email) : normalizeEmail(users[index].email);
  if (users.some((u) => u.id !== id && isNotDeleted(u) && normalizeEmail(u.email) === normalized)) {
    throw new Error("email_exists");
  }
  const updated = {
    ...users[index],
    ...(email !== undefined ? { email: normalized } : {}),
    ...(name !== undefined ? { name: String(name).trim() } : {}),
    ...(active !== undefined ? { active } : {}),
    ...(blocked !== undefined ? { blocked: Boolean(blocked) } : {}),
    ...(modules !== undefined
      ? { modules: Array.isArray(modules) ? modules : [...DEFAULT_AGENT_MODULES] }
      : {}),
    ...(crmRole !== undefined ? { crmRole: normalizeCrmRole(crmRole) } : {}),
    ...(phone !== undefined ? { phone: phone ? String(phone).trim() : null } : {}),
  };
  users[index] = updated;
  writeRawUsers(users);
  return updated;
}

export function softDeleteDemoAppUser(id) {
  return updateDemoAppUser(id, { active: false });
}

export function setDemoUserBlocked(id, blocked) {
  return updateDemoAppUser(id, { blocked: Boolean(blocked) });
}

export function setDemoUserPassword(id, password) {
  const users = readRawUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index < 0) throw new Error("not_found");
  users[index] = {
    ...users[index],
    password: String(password),
    needsPasswordSetup: false,
  };
  writeRawUsers(users);
  return users[index];
}

/** מנהל — הגדרת/איפוס סיסמה (גלויה בפאנל ניהול) */
export function setDemoUserPasswordByAdmin(id, password, { forceSetup = true } = {}) {
  const users = readRawUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index < 0) throw new Error("not_found");
  users[index] = {
    ...users[index],
    password: String(password),
    needsPasswordSetup: Boolean(forceSetup),
  };
  writeRawUsers(users);
  return users[index];
}

export function verifyDemoUserPassword(user, password) {
  if (!user?.password) return false;
  return user.password === String(password);
}

export function requestDemoPasswordReset(email) {
  const user = findDemoUserByEmail(email);
  if (!user) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    message: `דמו: איפוס סיסמה ל־${user.email} — פנה למנהל.`,
  };
}
