import { verifyBearerAgent } from "../agent/agentAuthService.js";

/**
 * Admin gate for bearer-authenticated admin API calls (Bearer JWT → agents row → is_admin).
 *
 * Deliberately does NOT apply the optional ADMIN_PIN second factor: these endpoints are called
 * by the admin UI with the agent's session token only — the client never prompts for or sends
 * a PIN, so requiring it (verifyAdminAgent(req, {})) made them always refuse when ADMIN_PIN
 * was set. ADMIN_PIN remains enforced only where a request body actually carries `adminPin`.
 *
 * @returns {Promise<null | { agent: object, authUser: object, accessToken: string }>}
 */
export async function verifyBearerAdmin(req) {
  const auth = await verifyBearerAgent(req);
  if (!auth?.agent?.isAdmin) return null;
  return auth;
}
