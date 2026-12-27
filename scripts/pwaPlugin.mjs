/**
 * Emits the web app manifest and service worker at build time so that each build
 * (production, demo, client edition) gets its own app name and a fresh SW version.
 *
 * Install to home screen:
 *   Android (Chrome / Samsung Internet): manifest + icons → "Install app".
 *   iPhone / iPad (Safari): apple-touch-icon + apple-mobile-web-app-* meta in index.html
 *   → Share → "Add to Home Screen".
 */

import { isWorkforceEdition, WORKFORCE_THEME, WORKFORCE_TITLE } from "./workforceEdition.mjs";

const DEFAULT_NAME = "מערכת ניהול מוקד";
const THEME_COLOR = "#8f38e5";
const BACKGROUND_COLOR = "#ffffff";

function workforceManifest(base) {
  return {
    ...base,
    name: WORKFORCE_TITLE,
    short_name: "AllInCenter",
    description: "ניהול משמרות והפסקות למוקדים",
    orientation: "any",
    theme_color: WORKFORCE_THEME,
    background_color: WORKFORCE_THEME,
    icons: base.icons.map((i) => ({ ...i, src: i.src.replace("/pwa/", "/workforce/") })),
  };
}

export function buildManifest(env = {}) {
  const name = String(env.VITE_APP_TITLE || "").trim() || DEFAULT_NAME;
  const shortName = String(env.VITE_APP_SHORT_NAME || "").trim() || "מוקד";
  const manifest = {
    id: "/",
    name,
    short_name: shortName,
    description: "ניהול הפסקות ומשמרות במוקד",
    lang: "he",
    dir: "rtl",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: THEME_COLOR,
    background_color: BACKGROUND_COLOR,
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/pwa/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
  return isWorkforceEdition(env) ? workforceManifest(manifest) : manifest;
}

export function buildServiceWorker(version, iconBase = "/pwa") {
  return `/* Generated at build time (scripts/pwaPlugin.mjs). */
const VERSION = ${JSON.stringify(version)};
const SHELL_CACHE = "shell-" + VERSION;
const ASSET_CACHE = "assets-" + VERSION;
const SHELL_URLS = ["/", "/manifest.webmanifest", "${iconBase}/icon-192.png", "${iconBase}/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== SHELL_CACHE && k !== ASSET_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Never touch other origins (Supabase, fonts, APIs) or our own serverless API.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Pages: always try the network first so a new deploy shows up immediately.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put("/", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error()))
    );
    return;
  }

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then((hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(ASSET_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
      )
    );
  }
});
`;
}

export function pwaPlugin(env = {}) {
  return {
    name: "app-pwa",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: JSON.stringify(buildManifest(env), null, 2),
      });
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: buildServiceWorker(
          new Date().toISOString(),
          isWorkforceEdition(env) ? "/workforce" : "/pwa"
        ),
      });
    },
  };
}
