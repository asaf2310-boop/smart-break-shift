import { Capacitor } from "@capacitor/core";
import { workforceDemoEnabled } from "@/constants/edition";

/** True when running inside the Capacitor Android/iOS shell (APK). */
export const isNativeApp = Capacitor.isNativePlatform();

/**
 * Native-shell integration: hardware back button and status bar.
 * No-op in the browser. Plugins are imported lazily so web bundles stay lean.
 */
export async function initNativeShell() {
  if (!isNativeApp) return;
  document.documentElement.classList.add("native-app");

  try {
    const { App } = await import("@capacitor/app");
    App.addListener("backButton", ({ canGoBack }) => {
      // Close an open Radix dialog/sheet first (they listen for Escape).
      const openDialog = document.querySelector('[role="dialog"][data-state="open"]');
      if (openDialog) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        return;
      }
      if (canGoBack && window.location.pathname !== "/") {
        window.history.back();
      } else {
        App.exitApp();
      }
    });
  } catch (error) {
    console.warn("[native] back button init failed", error);
  }

  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: workforceDemoEnabled ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: workforceDemoEnabled ? "#15133e" : "#8f38e5" });
  } catch (error) {
    console.warn("[native] status bar init failed", error);
  }

  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {
    /* optional */
  }
}
