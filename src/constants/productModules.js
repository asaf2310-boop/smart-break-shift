/**
 * Product edition — which features this build ships with.
 *
 * Build-time: VITE_ENABLED_MODULES="breaks,shifts" (comma separated).
 * Empty / unset → every feature is available (full product).
 *
 * Besides the agent module ids (src/constants/agentModules.js) it accepts
 * pseudo-features that are not per-agent modules:
 *   - "telephony"  → floating softphone widget
 */
const raw = String(import.meta.env.VITE_ENABLED_MODULES ?? "").trim();

/** @type {Set<string> | null} null = full product */
export const productModuleIds = raw
  ? new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))
  : null;

export const isLimitedEdition = productModuleIds !== null;

export function isProductModuleEnabled(moduleId) {
  return productModuleIds === null || productModuleIds.has(moduleId);
}
