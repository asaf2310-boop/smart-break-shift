import { createClient } from "@supabase/supabase-js";

let adminClient = null;

export function getSupabaseUrl() {
  const raw = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  return raw.replace(/\/+$/, "");
}

export function getSupabaseServiceKey() {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
}

export function isPgVectorConfigured() {
  return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
}

export function getSupabaseAdmin() {
  if (adminClient) return adminClient;
  const url = getSupabaseUrl();
  const key = getSupabaseServiceKey();
  if (!url || !key) return null;
  adminClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

const SAFE_TENANT_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Normalize a client-supplied tenant id. Returns null when empty or when it
 * contains characters that could alter a PostgREST filter expression
 * (commas, parentheses, dots-operators, quotes …).
 */
export function sanitizeTenantId(value) {
  if (value === undefined || value === null) return null;
  const id = String(value).trim();
  if (!id) return null;
  return SAFE_TENANT_ID_RE.test(id) ? id : null;
}

/**
 * Apply "tenant_id is null OR tenant_id = <tenantId>" safely.
 * Never interpolates unvalidated input into `.or()` (PostgREST filter injection).
 */
export function applyTenantOrFilter(query, tenantId) {
  const safe = sanitizeTenantId(tenantId);
  if (!safe) return query;
  return query.or(`tenant_id.is.null,tenant_id.eq."${safe}"`);
}
