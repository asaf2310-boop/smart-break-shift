import { workforceDemoEnabled } from "@/constants/edition";

const APP_TITLE = "מערכת ניהול מוקד";

const APP_DESCRIPTION =
  "מערכת לניהול הפסקות, אילוצי משמרות ושיבוץ שבועי במוקד.";

/** Build-time override via VITE_APP_TITLE; otherwise production default. */
export function getAppTitle() {
  if (workforceDemoEnabled) return "AllInCenter – ניהול משמרות והפסקות";
  const override = String(import.meta.env.VITE_APP_TITLE ?? "").trim();
  if (override) return override;
  return APP_TITLE;
}

function getAppDescription() {
  if (workforceDemoEnabled) return "ניהול משמרות והפסקות למוקדים – כל המוקד במקום אחד.";
  return APP_DESCRIPTION;
}

function setMetaContent(selector, content) {
  const el = document.querySelector(selector);
  if (el) el.setAttribute("content", content);
}

/** Sync document title and social meta tags with demo/live mode. */
export function applyAppTitle() {
  const title = getAppTitle();
  const description = getAppDescription();

  document.title = title;
  setMetaContent('meta[name="description"]', description);
  setMetaContent('meta[property="og:title"]', title);
  setMetaContent('meta[property="og:description"]', description);
  setMetaContent('meta[name="twitter:title"]', title);
  setMetaContent('meta[name="twitter:description"]', description);
}
