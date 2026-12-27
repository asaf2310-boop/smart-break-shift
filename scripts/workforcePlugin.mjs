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
.wf-splash{position:fixed;inset:0;display:grid;place-items:center;background:${WORKFORCE_THEME}}
.wf-splash img{width:160px;height:auto}
</style><div class="wf-splash"><img src="/workforce/logo.webp" width="530" height="394" alt="AllInCenter"></div>`;

/**
 * iOS launch images: the same picture as the splash above, so opening from the
 * home screen has no white flash. Rendered by scripts/render-workforce-splash.mjs.
 */
export const IOS_SCREENS = [
  [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3],
  [390, 844, 3], [393, 852, 3], [402, 874, 3], [420, 912, 3], [428, 926, 3],
  [430, 932, 3], [440, 956, 3], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2],
  [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2],
];
const STARTUP_IMAGES = IOS_SCREENS.map(
  ([w, h, r]) =>
    `<link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" href="/workforce/splash/${w * r}x${h * r}.png" />`
).join("\n    ");

/** index.html branding, local fonts only, and a lean dist for the workforce demo. */
export function workforcePlugin() {
  let outDir = "dist";
  return {
    name: "workforce-edition",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html, { bundle } = {}) {
      // The faces the first screens need, so the first text already has its final shape.
      const fonts = Object.keys(bundle || {})
        .filter((f) => /(assistant-hebrew|manrope-latin|rubik-hebrew|space-grotesk-latin)-wght[^/]*\.woff2$/.test(f))
        .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${f}" />`)
        .join("\n    ");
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
        .replace("</head>", `  ${fonts}\n    ${STARTUP_IMAGES}\n  </head>`)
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

/** Every other edition: the demo's static files (logo set, iOS launch images) stay out of dist. */
export function withoutWorkforceMedia() {
  let outDir = "dist";
  return {
    name: "without-workforce-media",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      rmSync(path.join(outDir, "workforce"), { recursive: true, force: true });
    },
  };
}
