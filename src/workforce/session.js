import { workforceDemoEnabled } from "@/constants/edition";
import { APP_USERS_STORAGE_KEY, listDemoAppUsers } from "@/lib/appUsersStore";
import { DEMO_STORE_KEY } from "@/api/demoClient";
import { agentLogout, setAgentSession } from "@/lib/agentAuth";
import { clearAllScheduleCaches, LAST_PUBLISHED_SCHEDULE_KEY } from "@/lib/shiftScheduleQuery";
import { WORKFORCE_EMPLOYEE_ID, WORKFORCE_MANAGER_ID } from "@/lib/workforceSeed";
import { restartDemoClock } from "@/lib/appClock";
import { AUDIT_KEY } from "./auditLog";

/** The fictional person behind a role. Falls back when the visitor blocked or removed them. */
function personaFor(role) {
  const users = listDemoAppUsers();
  if (role === "manager") return users.find((u) => u.id === WORKFORCE_MANAGER_ID) || null;
  return users.find((u) => u.id === WORKFORCE_EMPLOYEE_ID) || users.find((u) => !u.isAdmin) || null;
}

/** Opens a fictional demo session. This module is only bundled in the workforce demo edition. */
export function enterDemo(role) {
  if (!workforceDemoEnabled) throw new Error("demo_only");
  const user = personaFor(role);
  if (!user) return false;
  // Replaces the whole session: nothing of the previous role survives a switch.
  setAgentSession({
    userId: user.id,
    email: user.email,
    displayName: user.name,
    modules: user.modules,
    needsPasswordSetup: false,
    isAdmin: user.isAdmin === true,
    crmRole: "none",
  });
  return true;
}

export const leaveDemo = () => agentLogout();

/** Restores the original scenario. The current role stays signed in. */
export function resetDemo() {
  for (const key of [
    DEMO_STORE_KEY,
    APP_USERS_STORAGE_KEY,
    LAST_PUBLISHED_SCHEDULE_KEY,
    "schedule-sms-demo-log-v1",
    AUDIT_KEY,
  ]) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("wf-draft:")) sessionStorage.removeItem(key);
  }
  clearAllScheduleCaches();
  restartDemoClock();
  window.dispatchEvent(new CustomEvent("demo-store-changed"));
  window.dispatchEvent(new CustomEvent("app-users-changed"));
}

/** Renaming a fictional employee also renames their bookings, so nothing is orphaned. */
export function renameInDemoStore(from, to) {
  const raw = localStorage.getItem(DEMO_STORE_KEY);
  if (!raw || !from || !to || from === to) return;
  const store = JSON.parse(raw);
  for (const key of Object.keys(store)) {
    if (!Array.isArray(store[key])) continue;
    store[key] = store[key].map((r) => (r.agent_name === from ? { ...r, agent_name: to } : r));
  }
  localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(store));
  window.dispatchEvent(new CustomEvent("demo-store-changed"));
}
