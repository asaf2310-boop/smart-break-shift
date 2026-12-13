/**
 * Support-session ownership — prefer the stable agent id (support_sessions.agent_auth_user_id,
 * stamped by supabase/security_phase26_support_session_agent_id.sql) and fall back to the
 * legacy display-name match only for rows that do not carry an id yet.
 *
 * Fail-soft: if the column does not exist yet (SQL not applied), queries retry without it
 * and ownership uses the legacy name match.
 */

export const SUPPORT_SESSION_AGENT_ID_COLUMN = "agent_auth_user_id";

let agentIdColumnMissing = false;

function normalizeName(value) {
  return String(value || "").trim().toLowerCase();
}

function isMissingColumnError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "");
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (msg.includes(SUPPORT_SESSION_AGENT_ID_COLUMN) && /does not exist|could not find/i.test(msg))
  );
}

/**
 * Load one support_sessions row with `columns` (+ agent_auth_user_id when available).
 * @returns {Promise<{ data: object | null, error: object | null }>}
 */
export async function selectSupportSessionRow(supabase, sessionId, columns) {
  const base = String(columns || "id").trim();
  if (!agentIdColumnMissing) {
    const res = await supabase
      .from("support_sessions")
      .select(`${base}, ${SUPPORT_SESSION_AGENT_ID_COLUMN}`)
      .eq("id", sessionId)
      .maybeSingle();
    if (!isMissingColumnError(res.error)) {
      return { data: res.data ?? null, error: res.error ?? null };
    }
    agentIdColumnMissing = true;
  }
  const res = await supabase
    .from("support_sessions")
    .select(base)
    .eq("id", sessionId)
    .maybeSingle();
  return { data: res.data ?? null, error: res.error ?? null };
}

function agentStableId(agent) {
  return String(agent?.authUserId || "").trim();
}

/** True when `agent` owns the session (id first; name only for legacy rows without an id). */
export function agentOwnsSupportSession(agent, session) {
  if (!agent || !session) return false;
  const rowAgentId = String(session[SUPPORT_SESSION_AGENT_ID_COLUMN] || "").trim();
  if (rowAgentId) {
    const id = agentStableId(agent);
    return Boolean(id) && id === rowAgentId;
  }
  const agentName = normalizeName(agent.displayName);
  const sessionAgent = normalizeName(session.agent_name);
  return Boolean(agentName && sessionAgent && agentName === sessionAgent);
}

/** Owner or admin. */
export function agentCanAccessSupportSession(agent, session) {
  if (!agent || !session) return false;
  if (agent.isAdmin === true) return true;
  return agentOwnsSupportSession(agent, session);
}

/**
 * Backfill agent_auth_user_id on a legacy row after the owner was verified by name.
 * Best-effort; never throws. Admin access does not stamp (admin is not the owner).
 */
export async function stampSupportSessionAgentId(supabase, session, agent) {
  try {
    if (!supabase || !session?.id || agentIdColumnMissing) return;
    if (!(SUPPORT_SESSION_AGENT_ID_COLUMN in session)) return;
    if (session[SUPPORT_SESSION_AGENT_ID_COLUMN]) return;
    const id = agentStableId(agent);
    if (!id || !agentOwnsSupportSession(agent, session)) return;
    const { error } = await supabase
      .from("support_sessions")
      .update({ [SUPPORT_SESSION_AGENT_ID_COLUMN]: id })
      .eq("id", session.id)
      .is(SUPPORT_SESSION_AGENT_ID_COLUMN, null);
    if (error) {
      if (isMissingColumnError(error)) agentIdColumnMissing = true;
      else console.warn("[supportSessionOwnership] stamp failed", error.message);
    }
  } catch (err) {
    console.warn("[supportSessionOwnership] stamp failed", err?.message || err);
  }
}
