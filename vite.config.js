import path from "path";
import { fileURLToPath } from "url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { pwaPlugin } from "./scripts/pwaPlugin.mjs";
import { isWorkforceEdition } from "./scripts/workforceEdition.mjs";
import { withoutWorkforceMedia, workforcePlugin } from "./scripts/workforcePlugin.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const workforce = isWorkforceEdition(env);
  return {
  logLevel: "error",
  define: { __WORKFORCE_DEMO__: JSON.stringify(workforce) },
  plugins: [react(), pwaPlugin(env), workforce ? workforcePlugin() : withoutWorkforceMedia()],
  assetsInclude: ["**/*.bcmap", "**/*.pfb"],
  resolve: {
    alias: {
      // The workforce demo has its own root; the regular App (CRM, telephony, …) is
      // not even bundled there, and src/workforce is not bundled anywhere else.
      ...(workforce
        ? { "@/App.jsx": path.resolve(__dirname, "./src/workforce/WorkforceRoot.jsx") }
        : {}),
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // שליחת מייל אמיתית: /api/send-email (Resend) רץ ב-Vercel או ב-vercel dev.
  // npm run dev בלבד — אין API; השתמשו ב-mailto או הריצו: npx vercel dev
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
  };
});
