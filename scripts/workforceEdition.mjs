/**
 * AllInCenter workforce demo edition (demo.allincenter.co.il + the demo APK).
 *
 * Active ONLY when the build is a demo build that ships exactly the breaks and
 * shifts modules. Every other configuration (production, customer deployments,
 * the full-product demo) resolves to false and builds the regular app: none of
 * the code under src/workforce is reachable from those bundles.
 */
export function isWorkforceEdition(env = {}) {
  if (String(env.VITE_DEMO_MODE || "").trim() !== "true") return false;
  const modules = String(env.VITE_ENABLED_MODULES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return modules.length > 0 && modules.every((m) => m === "breaks" || m === "shifts");
}

export const WORKFORCE_TITLE = "AllInCenter – ניהול משמרות והפסקות";
export const WORKFORCE_THEME = "#f5f7fa";
