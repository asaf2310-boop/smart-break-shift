/**
 * Renders the iOS launch images of the workforce demo (public/workforce/splash).
 * Run after a logo change: node scripts/render-workforce-splash.mjs
 * Needs Playwright (not a project dependency).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { IOS_SCREENS } from "./workforcePlugin.mjs";

const { chromium } = createRequire("/")("playwright");
const out = new URL("../public/workforce/splash/", import.meta.url).pathname;
const logo = readFileSync(new URL("../public/workforce/logo.webp", import.meta.url)).toString("base64");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
for (const [width, height, deviceScaleFactor] of IOS_SCREENS) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:#15133e">
    <span style="display:grid;place-items:center;width:222px;height:155px;border-radius:39px;background:#fff">
    <img style="width:160px" src="data:image/webp;base64,${logo}"></span>`);
  await page.locator("img").evaluate((img) => img.decode());
  await page.screenshot({ path: `${out}${width * deviceScaleFactor}x${height * deviceScaleFactor}.png` });
  await page.close();
}
await browser.close();
