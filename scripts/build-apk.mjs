#!/usr/bin/env node
/**
 * Build the Android APK (demo mode) — cross-platform (Windows / macOS / Linux).
 *
 *   npm run build:apk
 *
 * Requirements: JDK 21, Android SDK (ANDROID_HOME or android/local.properties).
 * Output: android/app/build/outputs/apk/release/app-release.apk
 * Signing: android/keystore.properties if present, otherwise the debug key.
 */
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { loadEnv } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd, cwd = root) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
};

run("npx vite build --mode apk");

// Limited edition (VITE_ENABLED_MODULES in .env.apk): drop media of features
// that are switched off so the APK stays small.
const env = loadEnv("apk", root, "VITE_");
const enabled = String(env.VITE_ENABLED_MODULES || "").split(",").map((s) => s.trim()).filter(Boolean);
if (enabled.length && !enabled.includes("knowledge_guide")) {
  const guideMedia = path.join(root, "dist/training/wealthy-guide");
  if (existsSync(guideMedia)) {
    rmSync(guideMedia, { recursive: true, force: true });
    console.log("Removed payment-guide media (knowledge_guide disabled in this edition)");
  }
}
run("npx cap sync android");

const gradlew = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
run(`${gradlew} assembleRelease --no-daemon`, path.join(root, "android"));

const apk = path.join(root, "android/app/build/outputs/apk/release/app-release.apk");
if (!existsSync(apk)) {
  console.error("APK not found at", apk);
  process.exit(1);
}
const outDir = path.join(root, "release");
mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, "AllinCenter-demo.apk");
copyFileSync(apk, target);
console.log(`\nAPK ready: ${target}`);
