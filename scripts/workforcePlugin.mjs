import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { WORKFORCE_THEME, WORKFORCE_TITLE } from "./workforceEdition.mjs";

/** Static media of other products / customers that must not ship with the workforce demo. */
const UNRELATED_PUBLIC = [
  "training",
  "brand",
  "brand-snapshots",
  "qa-screen-share.html",
  // Previous brand files; the workforce demo has its own set under /workforce.
  "pwa",
  "favicon.svg",
  "allincenter-icon.png",
  "allincenter-icon-bright.png",
  "allincenter-logo.png",
  "allincenter-logo-bright.png",
  "allincenter-logo-allincenter-hero.png",
];

const SPLASH = `<style>
.wf-splash{position:fixed;inset:0;display:grid;place-items:center;background:radial-gradient(90% 60% at 50% 0,#3920a8,#15133e 70%)}
.wf-splash span{display:grid;place-items:center;width:148px;height:122px;border-radius:32px;background:#fff}
.wf-splash img{width:112px;height:auto}
</style><div class="wf-splash"><span><img src="/workforce/logo.webp" width="530" height="394" alt="AllInCenter"></span></div>`;

/** index.html branding, local fonts only, and a lean dist for the workforce demo. */
export function workforcePlugin() {
  let outDir = "dist";
  return {
    name: "workforce-edition",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      return html
        .replace(/<title>.*?<\/title>/, `<title>${WORKFORCE_TITLE}</title>`)
        .replace(/מערכת ניהול מוקד/g, WORKFORCE_TITLE)
        .replace(/מערכת לניהול הפסקות, (אילוצי משמרות ושיבוץ שבועי|משמרות וזמינות) במוקד\./g, "ניהול משמרות והפסקות למוקדים – כל המוקד במקום אחד.")
        .replace(/(name="theme-color" content=")[^"]*/, `$1${WORKFORCE_THEME}`)
        .replace(/(name="apple-mobile-web-app-title" content=")[^"]*/, "$1AllInCenter")
        .replace(/<link rel="icon"[^>]*>/, '<link rel="icon" type="image/png" href="/workforce/favicon.png" />')
        .replace("/pwa/apple-touch-icon.png", "/workforce/apple-touch-icon.png")
        .replace(/<link rel="preconnect"[^>]*>\s*/g, "")
        .replace(/<link\s+href="https:\/\/fonts\.googleapis\.com[^>]*>\s*/g, "")
        .replace('<div id="root"></div>', `<div id="root">${SPLASH}</div>`);
    },
    closeBundle() {
      for (const name of UNRELATED_PUBLIC) {
        const target = path.join(outDir, name);
        if (existsSync(target)) rmSync(target, { recursive: true, force: true });
      }
    },
  };
}
