import { isProductModuleEnabled } from "@/constants/productModules";
import { demoModeEnabled } from "./demoMode";

/**
 * צ'אט לקוחות + בוט — בדמו תמיד; בלייב: VITE_CUSTOMER_CHAT_ENABLED=true
 * (נתונים ב-localStorage עד חיבור Supabase)
 */
export const customerChatEnabled =
  isProductModuleEnabled("customer_chat") &&
  (demoModeEnabled || import.meta.env.VITE_CUSTOMER_CHAT_ENABLED === "true");
