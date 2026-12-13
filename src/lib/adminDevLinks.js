import { customerChatEnabled, crmEnabled, demoModeEnabled } from "@/api/demoClient";
import { isNativeApp } from "@/lib/nativePlatform";
import { isLimitedEdition, isProductModuleEnabled } from "@/constants/productModules";

const ADMIN_DEV_ROUTES_CORE = [
  { path: "/admin", label: "דשבורד מנהל" },
  { path: "/admin/shifts", label: "משמרות (מנהל)" },
  { path: "/admin/users", label: "נציגים" },
  { path: "/admin/recordings", label: "הקלטות" },
  { path: "/admin/metrics", label: "מדדים" },
  { path: "/admin/security-audit", label: "יומן ביקורת אבטחה" },
  { path: "/admin/sms-stats", label: "סטטיסטיקת SMS לפי נציג" },
  { path: "/admin/review-sms", label: "דירוג גוגל (הגדרות)" },
  { path: "/admin/knowledge", label: "ניהול ידע" },
  { path: "/admin/knowledge/payment-guide", label: "מדריך תשלומים (אדמין)" },
  { path: "/admin/knowledge/ai-agent", label: "סוכן AI (אדמין)" },
  { path: "/ai-agent", label: "סוכן AI" },
];

const ADMIN_DEV_ROUTES_CRM = [{ path: "/crm", label: "CRM (נציגים)" }];

const ADMIN_DEV_ROUTES_CUSTOMER_CHAT = [
  { path: "/admin/customer-chat", label: "בוט צ'אט לקוחות" },
  { path: "/chat/guest", label: "צ'אט לקוח (אורח)" },
  { path: "/customer-chat", label: "צ'אט לקוחות (נציג)" },
];

/** Admin routes from App.jsx — keep in sync when adding /admin/* pages. */
const DEV_ROUTE_MODULES = {
  "/admin/recordings": "remote_support",
  "/admin/metrics": "metrics",
  "/admin/sms-stats": "google_review",
  "/admin/review-sms": "google_review",
  "/admin/knowledge": "knowledge_guide",
  "/admin/knowledge/payment-guide": "knowledge_guide",
  "/admin/knowledge/ai-agent": "ai_agent",
  "/ai-agent": "ai_agent",
};

export const ADMIN_DEV_ROUTES = [
  ...ADMIN_DEV_ROUTES_CORE.filter((r) => isProductModuleEnabled(DEV_ROUTE_MODULES[r.path] || "breaks")),
  ...(crmEnabled ? ADMIN_DEV_ROUTES_CRM : []),
  ...(customerChatEnabled ? ADMIN_DEV_ROUTES_CUSTOMER_CHAT : []),
];

export function isAdminDevLinksVisible() {
  // Client editions (VITE_ENABLED_MODULES) and the native app never show developer links.
  if (isNativeApp || isLimitedEdition) return false;
  return import.meta.env.DEV || demoModeEnabled;
}

export function buildAdminDevUrl(origin, path) {
  const base = (origin || "").replace(/\/$/, "");
  return `${base}${path}`;
}
