import { isNativeApp } from "@/lib/nativePlatform";

/**
 * Home-screen web app support (Android + iPhone).
 * - registers /sw.js (generated at build by scripts/pwaPlugin.mjs)
 * - keeps Chrome's beforeinstallprompt event so the banner can offer one-tap install
 */

let deferredPrompt = null;
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn();
}

export function subscribeInstallPrompt(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function canPromptInstall() {
  return deferredPrompt !== null;
}

/** Shows Chrome's install dialog. Returns "accepted" | "dismissed" | "unavailable". */
export async function promptInstall() {
  if (!deferredPrompt) return "unavailable";
  const evt = deferredPrompt;
  deferredPrompt = null;
  notify();
  evt.prompt();
  try {
    const choice = await evt.userChoice;
    return choice?.outcome || "dismissed";
  } catch {
    return "dismissed";
  }
}

export function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    window.navigator.standalone === true
  );
}

export function isIos() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function initPwa() {
  if (typeof window === "undefined" || isNativeApp) return;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("[pwa] service worker registration failed", err);
      });
    });
  }
}
