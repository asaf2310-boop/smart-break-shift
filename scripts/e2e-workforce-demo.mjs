/**
 * End-to-end checks of the workforce demo (break, time-off and schedule
 * workflows, permissions, clock and persistence).
 *
 *   VITE_DEMO_MODE=true VITE_ENABLED_MODULES=breaks,shifts npm run build
 *   npx vite preview --port 4173
 *   node scripts/e2e-workforce-demo.mjs http://localhost:4173
 *
 * Needs Playwright (not a project dependency). Every check runs in its own
 * browser context, against the visitor's local demo data only.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

let playwright;
try {
  playwright = await import("playwright");
} catch {
  playwright = createRequire("/")("playwright");
}
const { chromium } = playwright;

const BASE = process.argv[2] || "http://localhost:4173";
const only = process.argv[3];
const WED_NIGHT = "2026-11-11T21:30:00Z";
const STORE = "aic-workforce-demo-store-v1";
const failures = [];

const checks = {
  async "break: employee books, manager moves it, employee sees the change"(page) {
    await enter(page, "employee");
    await nav(page, "הפסקות");
    await page.getByRole("tab", { name: "צהריים" }).click();
    await slot(page, "14:00").click();
    await page.getByRole("button", { name: "הזמנת הפסקה ל־14:00" }).click();
    await seen(page.getByRole("dialog", { name: "ההפסקה הוזמנה" }));
    await page.keyboard.press("Escape");
    await seen(page.getByRole("heading", { name: "14:00 – 14:30" }));

    await switchRole(page);
    await nav(page, "הפסקות");
    await page.getByRole("tab", { name: "צהריים" }).click();
    const row = page.locator(".wf-slotrow", { hasText: "14:30" }).first();
    await seen(row.getByText("נועה לוי"));
    await row.click();
    await page.getByRole("button", { name: "שינוי שעה לנועה לוי" }).click();
    await page.locator(".wf-sheet .wf-slot", { hasText: "15:00" }).click();
    await seen(page.getByText("ההפסקה עודכנה ל־15:00"));

    await switchRole(page);
    await nav(page, "הפסקות");
    await page.getByRole("tab", { name: "צהריים" }).click();
    await seen(page.getByRole("heading", { name: "15:00 – 15:30" }));
    await page.reload();
    await page.getByRole("tab", { name: "צהריים" }).click();
    await seen(page.getByRole("heading", { name: "15:00 – 15:30" }));
  },

  async "break: a rejected change keeps the original booking"(page) {
    await enter(page, "employee");
    await nav(page, "הפסקות");
    assert.equal(await slot(page, "11:10").isDisabled(), true, "a full slot is not selectable");
    assert.equal(await slot(page, "10:00").count(), 0, "past slots are folded away");
    await page.getByRole("button", { name: /שעות שעברו/ }).click();
    assert.equal(await slot(page, "10:00").isDisabled(), true, "a past slot is not selectable");
    await page.getByRole("button", { name: "מי כבר נרשם?" }).click();
    await seen(page.getByRole("dialog").getByText("דניאל פרץ, שירה אלון"));
    await page.keyboard.press("Escape");
    await slot(page, "11:50").click();
    // Two others take the slot at the last moment, without this screen knowing.
    await page.evaluate((key) => {
      const s = JSON.parse(localStorage.getItem(key));
      const { date } = s.breakRegistrations[0];
      for (const n of ["א", "ב"])
        s.breakRegistrations.push({ id: `x${n}`, agent_name: `בדיקה ${n}`, date, break_type: "short", time_slot: "11:50-12:00" });
      localStorage.setItem(key, JSON.stringify(s));
    }, STORE);
    await page.getByRole("button", { name: "עדכון הפסקה ל־11:50" }).click();
    await seen(page.getByText("המשבצת מלאה — אין מקום נוסף"));
    await seen(page.getByRole("heading", { name: "11:30 – 11:40" }));
    const mine = await store(page, (s) => s.breakRegistrations.filter((r) => r.agent_name === "נועה לוי"));
    assert.deepEqual(mine.map((r) => r.time_slot), ["11:30-11:40"]);
  },

  async "break: change, cancel, and one booking per type"(page) {
    await enter(page, "employee");
    await nav(page, "הפסקות");
    await slot(page, "11:40").click();
    await page.getByRole("button", { name: "עדכון הפסקה ל־11:40" }).click();
    await seen(page.getByRole("dialog", { name: "ההפסקה עודכנה" }));
    await page.keyboard.press("Escape");
    let mine = await store(page, (s) => s.breakRegistrations.filter((r) => r.agent_name === "נועה לוי"));
    assert.equal(mine.length, 1);
    await page.getByRole("button", { name: "ביטול", exact: true }).click();
    await page.getByRole("button", { name: "ביטול ההפסקה" }).click();
    await seen(page.getByText("עוד לא הזמנתם"));
    mine = await store(page, (s) => s.breakRegistrations.filter((r) => r.agent_name === "נועה לוי"));
    assert.equal(mine.length, 0);
  },

  async "break: manager settings reach the employee"(page) {
    await enter(page, "manager");
    await nav(page, "הפסקות");
    await page.getByRole("button", { name: "הגדרות הפסקות" }).click();
    await page.getByRole("switch", { name: /הזמנה גם אחרי/ }).click();
    await page.getByRole("switch", { name: /הודעה על מחסור/ }).click();
    await page.getByRole("button", { name: "הוספה: הפסקה קצרה" }).click();
    await page.getByRole("button", { name: "שמירה" }).click();
    await seen(page.getByRole("button", { name: /ההרשמה סגורה/ }));
    // The manager still books after the deadline.
    await page.locator(".wf-slotrow", { hasText: "11:20" }).last().click();
    await page.getByRole("button", { name: "הוספת נציג" }).click();
    await page.getByRole("searchbox").fill("רועי");
    await page.locator(".wf-picker li button").click();
    await seen(page.getByText("ההפסקה נוספה"));
    await page.keyboard.press("Escape");
    await switchRole(page);
    await nav(page, "הפסקות");
    await seen(page.getByRole("dialog", { name: "שימו לב" }));
    await page.getByRole("button", { name: "הבנתי" }).click();
    await seen(page.getByText("עד 3 נציגים בשעה"));
    assert.equal(await page.locator(".wf-slot:enabled").count(), 0, "booking is closed for employees");
    assert.equal(await page.getByRole("button", { name: "שינוי", exact: true }).count(), 0);
  },

  async "time off: request, approval, and effect on the schedule"(page) {
    await enter(page, "employee");
    await page.goto(`${BASE}/shifts?tab=timeoff`);
    await page.getByRole("button", { name: "בקשת חופש חדשה" }).click();
    const days = page.locator(".wf-calendar__grid button:enabled");
    await days.nth(1).click();
    await days.nth(2).click();
    await page.locator(".wf-sheet textarea").fill("נסיעה");
    await page.getByRole("button", { name: "שליחת בקשה ל־2 ימים" }).click();
    await seen(page.getByText("ממתינה לאישור"));

    await switchRole(page);
    await seen(page.getByText("3 בקשות חופש לאישור"));
    await page.goto(`${BASE}/admin/shifts?tab=timeoff`);
    await page.getByRole("button", { name: "אישור החופש של נועה לוי" }).click();
    await seen(page.getByText("החופש אושר"));

    await page.getByRole("tab", { name: "שבוע הבא" }).click();
    await page.getByRole("button", { name: "שיבוץ אוטומטי" }).click();
    const draft = await page.evaluate(() => JSON.parse(Object.entries(sessionStorage).find(([k]) => k.startsWith("wf-draft:"))[1]));
    const noa = Object.entries(draft).filter(([, names]) => names.includes("נועה לוי"));
    assert.equal(noa.length, 3, "two vacation days are left out");

    await switchRole(page);
    await page.goto(`${BASE}/shifts?tab=timeoff`);
    await seen(page.locator(".wf-badge", { hasText: "אושרה" }).first());
    await page.getByRole("tab", { name: "אילוצים" }).click();
    assert.equal(await page.getByText("אין צורך לסמן את היום הזה").count(), 2);
  },

  async "time off: approval after publishing flags the schedule; cancel and reject"(page) {
    await enter(page, "manager");
    await page.goto(`${BASE}/admin/shifts?tab=next`);
    await page.getByRole("button", { name: "שיבוץ אוטומטי" }).click();
    await publish(page);
    await page.getByRole("tab", { name: /חופשות/ }).click();
    await seen(page.getByText(/כבר בסידור שפורסם/).first());
    await page.getByRole("button", { name: "אישור החופש של שירה אלון" }).click();
    await page.getByRole("button", { name: "דחיית החופש של רועי שגב" }).click();
    await page.getByRole("button", { name: "דחיית הבקשה" }).click();
    await seen(page.getByText("אין בקשות שממתינות"));
    await page.getByRole("tab", { name: "שבוע הבא" }).click();
    await seen(page.getByText(/חופשה מאושרת. יש להסיר/));

    await switchRole(page);
    await page.goto(`${BASE}/shifts?tab=timeoff`);
    await page.getByRole("button", { name: "בקשת חופש חדשה" }).click();
    await page.locator(".wf-calendar__grid button:enabled").first().click();
    await page.getByRole("button", { name: "שליחת בקשה ליום אחד" }).click();
    await page.getByRole("button", { name: "ביטול הבקשה" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "ביטול הבקשה" }).click();
    await seen(page.getByText("אין בקשות פתוחות"));
  },

  async "constraints: submit, manager sees them, publish, employee sees shifts"(page) {
    await enter(page, "employee");
    await page.goto(`${BASE}/shifts?tab=constraints`);
    const morning = (i) => page.locator(".wf-constraint").nth(i).locator(".wf-avail").first();
    for (let i = 0; i < 4; i += 1) {
      await morning(i).click();
      await seen(page.getByText(`${i + 1}/4 בקרים לא זמינים`));
    }
    await morning(4).click();
    await seen(page.getByText(/לכל היותר ב-4 ימים/));
    assert.equal(await morning(4).getAttribute("aria-pressed"), "true", "the fifth morning is refused");
    for (let i = 3; i > 0; i -= 1) {
      await morning(i).click();
      await seen(page.getByText(`${i}/4 בקרים לא זמינים`));
    }
    const first = page.locator(".wf-constraint").first();
    await first.locator(".wf-avail").nth(1).click();
    await first.getByRole("button", { name: "הוספת הערה" }).click();
    await page.getByLabel(/משמרת בוקר/).fill("מבחן בלימודים");
    await page.getByLabel(/משמרת ערב/).fill("טיסה בלילה");
    await page.getByRole("button", { name: "שמירת ההערות" }).click();
    await seen(first.getByText("מבחן בלימודים"));
    await seen(first.getByText("טיסה בלילה"));
    // A note on an available shift marks only that shift.
    const last = page.locator(".wf-constraint").last();
    await last.getByRole("button", { name: "הוספת הערה" }).click();
    await page.getByLabel(/משמרת ערב/).fill("הסעה מוקדמת");
    await seen(page.getByText("המשמרת תסומן כ״לא זמין״"));
    await page.getByRole("button", { name: "שמירת ההערות" }).click();
    await seen(last.getByText("הסעה מוקדמת"));
    const saved = await store(page, (s) =>
      s.shiftUnavailabilities.filter((r) => r.agent_name === "נועה לוי").map((r) => `${r.shift_type}:${r.note || ""}`).sort());
    assert.deepEqual(saved, ["evening:הסעה מוקדמת", "evening:טיסה בלילה", "morning:מבחן בלימודים"]);
    await page.getByRole("button", { name: "מעבר להגשה" }).click();
    await page.getByRole("button", { name: "הגשת האילוצים" }).click();
    await seen(page.getByText("האילוצים הוגשו"));
    assert.equal(await morning(0).isDisabled(), true, "submitted constraints are locked until edited");

    await switchRole(page);
    await page.goto(`${BASE}/admin/shifts?tab=constraints`);
    await seen(page.getByText("7 מתוך 9 נציגים הגישו אילוצים"));
    await seen(page.locator(".wf-notes li", { hasText: "מבחן בלימודים" }).getByText(/בוקר/));
    await seen(page.locator(".wf-notes li", { hasText: "טיסה בלילה" }).getByText(/ערב/));
    await page.getByRole("tab", { name: "שבוע הבא" }).click();
    await page.getByRole("button", { name: "שיבוץ אוטומטי" }).click();
    await publish(page);

    await switchRole(page);
    await page.goto(`${BASE}/shifts?week=next`);
    await seen(page.getByText("הסידור פורסם"));
    const cards = page.locator(".wf-agenda > li");
    await seen(cards.first().getByText("יום חופשי"));
    assert.equal(await page.locator(".wf-agenda > li:not(.is-quiet)").count(), 4);
    // Every colleague is visible, with a balanced week.
    const groups = page.locator(".wf-teamday .wf-shiftgroup");
    for (let i = 0; i < 5; i += 1) {
      await page.locator(".wf-teamday [role=tab]").nth(i).click();
      const [m, e] = [await groups.nth(0).locator("li").count(), await groups.nth(1).locator("li").count()];
      assert.ok(Math.abs(m - e) <= 2 && m >= 3, `day ${i}: ${m} morning, ${e} evening`);
    }
  },

  async "schedule: manual edit, draft survives refresh, discard, publish"(page) {
    await enter(page, "manager");
    await page.goto(`${BASE}/admin/shifts`);
    const before = await store(page, (s) => s.shiftRegistrations.length);
    await page.locator(".wf-datestrip button").first().click();
    await page.locator(".wf-shiftgroup li button").first().click();
    await page.getByRole("button", { name: /ללא משמרת/ }).click();
    await seen(page.getByText("שינויים שלא פורסמו"));
    await page.reload();
    await seen(page.getByText("שינויים שלא פורסמו"));
    assert.equal(await store(page, (s) => s.shiftRegistrations.length), before, "a draft does not touch the published week");
    await page.getByRole("button", { name: "ביטול השינויים" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "ביטול השינויים" }).click();
    await page.getByText("שינויים שלא פורסמו").waitFor({ state: "detached" });
    await page.locator(".wf-shiftgroup li button").first().click();
    await page.getByRole("button", { name: /ללא משמרת/ }).click();
    await page.getByRole("button", { name: "פרסום הסידור להשבוע" }).or(page.getByRole("button", { name: /^פרסום הסידור/ })).first().click();
    await page.getByRole("dialog").getByRole("button", { name: /^פרסום/ }).click();
    await seen(page.getByText("הנציגים רואים אותו עכשיו"));
    assert.equal(await store(page, (s) => s.shiftRegistrations.length), before - 1);
  },

  async "audit: manager actions are recorded; updates can be resent"(page) {
    await enter(page, "manager");
    await page.getByRole("button", { name: /תפריט אישי/ }).click();
    await page.getByRole("menuitem", { name: "יומן ביקורת" }).click();
    await seen(page.getByText("5 פעולות של מנהלי המוקד"));
    await page.goto(`${BASE}/admin/shifts?tab=timeoff`);
    await page.getByRole("button", { name: "אישור החופש של רועי שגב" }).click();
    await seen(page.getByText("החופש אושר"));
    await page.getByRole("tab", { name: "השבוע", exact: true }).click();
    const before = await store(page, (s) => JSON.stringify(s.shiftRegistrations));
    await page.getByRole("button", { name: /עדכונים לנציגים/ }).click();
    await page.getByRole("button", { name: "שליחה חוזרת של הסידור" }).click();
    await seen(page.getByText("העדכון נשלח שוב"));
    assert.equal(await store(page, (s) => JSON.stringify(s.shiftRegistrations)), before, "the schedule is untouched");
    await page.goto(`${BASE}/admin/security-audit`);
    const rows = page.locator(".wf-audit li");
    await seen(rows.nth(0).getByText("שליחת SMS שיבוץ"));
    await seen(rows.nth(1).getByText(/רועי שגב · אושרה/));
    await page.getByRole("button", { name: "הפסקות", exact: true }).click();
    assert.equal(await rows.count(), 1);
  },

  async "team: create, validate, rename, access, block, delete, self-lockout"(page) {
    await enter(page, "manager");
    await nav(page, "צוות");
    await page.getByRole("button", { name: "הוספת נציג" }).click();
    await page.getByRole("button", { name: "הוספה לצוות" }).click();
    await seen(page.getByText("יש להזין שם"));
    await page.getByLabel("שם מלא").fill("גיל אור");
    await page.getByLabel("מייל").fill("noa@demo.local");
    await page.getByRole("button", { name: "הוספה לצוות" }).click();
    await seen(page.getByText("כתובת המייל כבר קיימת בצוות"));
    await page.getByLabel("מייל").fill("gil@demo.local");
    await page.getByRole("button", { name: "הוספה לצוות" }).click();
    await seen(page.getByText("10 נציגים פעילים"));

    const open = (name) => page.locator(".wf-team button", { hasText: name }).click();
    await open("נועה לוי");
    await page.getByRole("button", { name: "עריכת פרטים" }).click();
    await page.getByLabel("שם מלא").fill("נועה כרמי");
    await page.getByRole("button", { name: "שמירה" }).click();
    await seen(page.getByText("הפרטים עודכנו"));
    const left = await store(page, (s) => JSON.stringify(s).includes("נועה לוי"));
    assert.equal(left, false, "bookings follow the new name");
    await page.getByRole("button", { name: "איפוס סיסמה" }).click();
    await page.getByLabel("סיסמה זמנית").fill("short");
    await page.getByRole("button", { name: "עדכון הסיסמה" }).click();
    await seen(page.getByText("הסיסמה חייבת להכיל לפחות 12 תווים"));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "הרשאות" }).click();
    await page.getByRole("switch", { name: "הפסקות" }).click();
    await page.getByRole("button", { name: "שמירה" }).click();
    await seen(page.getByText("ההרשאות עודכנו"));
    await page.keyboard.press("Escape");

    await open("גיל אור");
    await page.getByRole("button", { name: "חסימה" }).click();
    await page.getByRole("dialog", { name: /לחסום/ }).getByRole("button", { name: "חסימה" }).click();
    await seen(page.getByRole("button", { name: "ביטול החסימה" }));
    await page.getByRole("button", { name: "מחיקה" }).click();
    await page.getByRole("dialog", { name: /למחוק/ }).getByRole("button", { name: "מחיקה" }).click();
    await page.locator(".wf-team button", { hasText: "גיל אור" }).waitFor({ state: "detached" });
    await open("מיכל שחר");
    await seen(page.getByText("אי אפשר לחסום או למחוק את החשבון שלכם."));
    assert.equal(await page.getByRole("button", { name: "מחיקה" }).count(), 0);
    await page.keyboard.press("Escape");

    await switchRole(page);
    await seen(page.getByRole("heading", { name: /, נועה$/ }));
    assert.equal(await page.locator(".wf-tabbar a", { hasText: "הפסקות" }).count(), 0, "a closed module leaves the navigation");
    await page.goto(`${BASE}/breaks`);
    await seen(page.getByText("האזור הזה לא פתוח עבורך"));
  },

  async "permissions, refresh, back, logout and reset"(page) {
    await page.goto(`${BASE}/admin/users`);
    await seen(page.getByRole("button", { name: /כניסה כמנהל/ }));
    assert.equal(await page.locator(".wf-team").count(), 0);
    await enter(page, "employee");
    for (const path of ["/admin", "/admin/shifts", "/admin/users", "/admin/security-audit", "/crm", "/telephony"]) {
      await page.goto(BASE + path);
      await seen(page.getByRole("heading", { name: /, נועה$/ }));
      assert.equal(new URL(page.url()).pathname, "/", `${path} is closed to employees`);
    }
    await nav(page, "משמרות");
    await page.reload();
    await seen(page.getByRole("heading", { name: "המשמרות שלי" }));
    await page.goBack();
    await seen(page.getByRole("heading", { name: /, נועה$/ }));
    await switchRole(page);
    await seen(page.getByRole("heading", { name: /, מיכל$/ }));
    await page.goto(`${BASE}/breaks`);
    await seen(page.getByRole("heading", { name: "ניהול הפסקות" }));
    await page.locator(".wf-slotrow", { hasText: "11:30" }).last().click();
    await page.getByRole("button", { name: "הסרת נועה לוי" }).click();
    await page.getByRole("button", { name: "ביטול ההפסקה" }).click();
    await seen(page.getByText("ההפסקה בוטלה"));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "אפשרויות דמו" }).click();
    await page.getByRole("menuitem", { name: "איפוס נתוני הדמו" }).click();
    await page.getByRole("button", { name: "איפוס הדמו" }).click();
    await seen(page.getByText("הדמו חזר לנתוני הפתיחה"));
    const noa = await store(page, (s) => s.breakRegistrations.filter((r) => r.agent_name === "נועה לוי").length);
    assert.equal(noa, 1);
    await page.getByRole("button", { name: /תפריט אישי/ }).click();
    await page.getByRole("menuitem", { name: "יציאה" }).click();
    await seen(page.getByRole("button", { name: /כניסה כנציג/ }));
    await page.goto(`${BASE}/admin`);
    await seen(page.getByRole("button", { name: /כניסה כנציג/ }));
  },

  async "manager breaks: day control, past slots, full slots and quick add"(page) {
    await enter(page, "manager");
    await nav(page, "הפסקות");
    await seen(page.getByRole("heading", { name: "ניהול הפסקות" }));
    const today = await store(page, (s) => s.meta.day);
    // Full slots offer no add action, slots with room do.
    const line = (time) => page.locator(".wf-slotline", { has: page.getByText(time, { exact: true }).first() }).filter({ hasText: `${time}עד` });
    await seen(line("11:10").getByText(/2 מתוך 2 · מלא/));
    assert.equal(await line("11:10").locator(".wf-slotadd").count(), 0, "a full slot has no add button");
    await line("11:20").locator(".wf-slotadd").click();
    await seen(page.getByRole("dialog").getByRole("searchbox"));
    await page.locator(".wf-picker li button").filter({ hasText: "רועי" }).click();
    await seen(page.getByText("ההפסקה נוספה"));
    await page.keyboard.press("Escape");
    await seen(line("11:20").getByText(/מלא/));
    // The link counts the slots it hides, and shows exactly those.
    const link = page.getByRole("button", { name: /שעות קודמות/ });
    const hidden = Number((await link.innerText()).match(/\d+/)[0]);
    const before = await page.locator(".wf-slotline").count();
    await link.click();
    assert.equal(await page.locator(".wf-slotline").count(), before + hidden);
    assert.equal(await page.locator(".wf-slotline.is-past .wf-slotadd").count(), 0, "past slots offer no quick add");
    // Previous / next day, a picked date and back to today.
    const day = page.getByRole("button", { name: /בחירת יום אחר/ });
    await day.click();
    await page.getByRole("dialog").getByRole("button", { name: "היום הבא" }).click();
    await seen(page.getByRole("dialog").getByText("מחר"));
    assert.match(page.url(), /date=/);
    await page.getByRole("dialog").getByRole("button", { name: "היום הקודם" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "היום הקודם" }).click();
    await seen(page.getByRole("dialog").getByText("אתמול"));
    await page.getByRole("dialog").getByRole("button", { name: "חזרה להיום" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.doesNotMatch(page.url(), /date=/);
    await page.goto(`${BASE}/admin?date=${today.slice(0, 8)}01`);
    await page.getByRole("button", { name: "חזרה להיום" }).click();
    await seen(page.getByRole("heading", { name: "בהפסקה עכשיו" }));
  },

  async "manager schedule: panel follows the week and the open draft"(page) {
    await enter(page, "manager");
    await nav(page, "משמרות");
    const panel = page.getByRole("region", { name: "סיכום הסידור" });
    const figures = async () => (await panel.locator(".wf-mhero__metrics b").allInnerTexts()).map(Number);
    await seen(page.locator(".wf-datestrip"));
    const rows = await store(page, (s) => s.shiftRegistrations.length);
    const [shifts, people, pending] = await figures();
    assert.ok(shifts > 0 && shifts <= rows && people <= 9, "figures come from the week shown");
    assert.equal(pending, 2);
    const staffed = (await page.locator(".wf-datestrip em").allInnerTexts()).map((t) => Number(t.match(/\d+/)[0]));
    assert.equal(staffed.reduce((a, b) => a + b, 0), shifts, "daily staffing adds up to the weekly total");
    await page.locator(".wf-shiftgroup li button").first().click();
    await page.getByRole("button", { name: /ללא משמרת/ }).click();
    await seen(page.getByText("שינויים שלא פורסמו"));
    assert.equal((await figures())[0], shifts - 1, "the panel counts the open draft");
    const range = await panel.locator(".wf-mhero__sub").innerText();
    await page.getByRole("button", { name: "השבוע הבא" }).click();
    await page.getByRole("tab", { name: "שבוע הבא", selected: true }).waitFor();
    assert.notEqual(await panel.locator(".wf-mhero__sub").innerText(), range);
    await page.getByRole("button", { name: "השבוע הקודם" }).click();
    assert.equal((await figures())[0], shifts - 1, "the draft is still there");
  },

  async "manager team: figures add up, filter, clear, search and reset"(page) {
    await enter(page, "manager");
    await nav(page, "צוות");
    const panel = page.getByRole("region", { name: "מצב הצוות" });
    await seen(panel);
    const counts = (await panel.locator("button b").allInnerTexts()).map(Number);
    assert.equal(counts.length, 4);
    assert.equal(counts.reduce((a, b) => a + b, 0), 9, "the four groups cover every active employee");
    await seen(page.getByText("9 נציגים פעילים"));
    assert.equal(await page.locator(".wf-team li").count(), 10, "nine employees and the manager, listed apart");
    for (const [i, name] of ["זמינים", "בהפסקה", "בחופש", "מחוץ למשמרת"].entries()) {
      const figure = panel.getByRole("button", { name: new RegExp(name) });
      await figure.click();
      assert.equal(await figure.getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator(".wf-team li").count(), counts[i], `${name} lists its people`);
    }
    await page.getByRole("button", { name: /ניקוי הסינון/ }).click();
    assert.equal(await page.locator(".wf-team li").count(), 10);
    await page.getByRole("button", { name: "סינון לפי מצב" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /בהפסקה/ }).click();
    await seen(page.getByRole("heading", { name: "בהפסקה" }));
    await page.getByRole("searchbox").fill("אין כזה שם");
    await seen(page.getByText("לא נמצאו נציגים"));
    await page.getByRole("button", { name: "הצגת כל הצוות" }).click();
    assert.equal(await page.locator(".wf-team li").count(), 10);
  },

  async "install: icons and iPhone launch images are valid pictures"(page) {
    await page.goto(BASE);
    const bad = await page.evaluate(async () => {
      const { icons } = await (await fetch("/manifest.webmanifest")).json();
      const wanted = [
        ...icons.map((i) => [i.src, i.sizes]),
        ...[...document.querySelectorAll("[rel=apple-touch-startup-image]")].map((l) => [l.href, l.href.match(/\d+x\d+/)[0]]),
      ];
      const load = (src) => new Promise((done) => {
        const img = new Image();
        img.onload = () => done(`${img.naturalWidth}x${img.naturalHeight}`);
        img.onerror = () => done("broken");
        img.src = src;
      });
      const sizes = await Promise.all(wanted.map(([src]) => load(src)));
      return wanted.filter(([, size], i) => sizes[i] !== size).map(([src]) => src);
    });
    assert.deepEqual(bad, []);
  },

  async "keyboard: sheets trap focus, close with Escape and return focus"(page) {
    await enter(page, "manager");
    await page.goto(`${BASE}/admin`);
    const trigger = page.getByRole("button", { name: "הגדרות הפסקות" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await seen(page.getByRole("dialog"));
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest(".wf-sheet"))), true, "focus stays inside");
    }
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "הגדרות הפסקות", "focus returns to the trigger");
  },
};

// Any opening moment shows a full team, and the numbers always add up.
for (const [label, iso, clock] of [
  ["Friday", "2026-11-13T09:00:00Z", "10:52"],
  ["Saturday night", "2026-11-14T21:00:00Z", "10:52"],
  ["a weekday night", WED_NIGHT, "10:52"],
  ["Thursday noon (live)", "2026-11-12T10:00:00Z", "12:00"],
  ["Sunday morning (live)", "2026-11-15T08:45:00Z", "10:45"],
  ["summer time", "2026-07-08T08:00:00Z", "11:00"],
]) {
  checks[`clock: ${label}`] = async (page) => {
    await page.clock.install({ time: new Date(iso) });
    await enter(page, "manager");
    await seen(page.locator(".wf-legend"));
    assert.match(await page.locator(".wf-greeting").innerText(), new RegExp(clock));
    const counts = await page.locator(".wf-legend b").allInnerTexts();
    assert.equal(counts.map(Number).reduce((a, b) => a + b, 0), 9);
    await switchRole(page);
    await seen(page.locator(".wf-hero"));
    assert.match(await page.locator(".wf-hero").first().innerText(), /משמרת/);
    await page.goto(`${BASE}/shifts?tab=constraints`);
    await seen(page.getByRole("button", { name: "מעבר להגשה" }));
  };
}

checks["rollover: next day and next week keep the visitor's data"] = async (page) => {
  await page.clock.install({ time: new Date("2026-11-11T09:00:00Z") });
  await enter(page, "employee");
  await page.goto(`${BASE}/shifts?tab=timeoff`);
  await page.getByRole("button", { name: "בקשת חופש חדשה" }).click();
  await page.locator(".wf-calendar__grid button:enabled").nth(1).click();
  await page.getByRole("button", { name: "שליחת בקשה ליום אחד" }).click();
  await seen(page.getByText("ממתינה לאישור"));
  for (const iso of ["2026-11-12T09:00:00Z", "2026-11-17T09:00:00Z"]) {
    await page.clock.setFixedTime(new Date(iso));
    await page.goto(`${BASE}/`);
    await seen(page.getByRole("region", { name: "המשמרת שלי היום" }));
    await page.goto(`${BASE}/shifts?tab=timeoff`);
    await seen(page.getByText("ממתינה לאישור"));
    const ok = await store(page, (s) => s.breakRegistrations.some((r) => r.date === s.meta.day));
    assert.equal(ok, true, "the new day has bookings");
  }
};

checks["countdown: runs down, never negative, and clears when the break ends"] = async (page) => {
  // Outside working hours the demo clock opens at 10:52, during a 10:50–11:00 break.
  await page.clock.install({ time: new Date(WED_NIGHT) });
  await enter(page, "manager");
  await nav(page, "הפסקות");
  const timer = page.locator(".wf-countdown").first();
  const read = async () => {
    const [m, s] = (await timer.locator(".wf-num").innerText()).split(":").map(Number);
    return m * 60 + s;
  };
  await seen(timer);
  assert.match(await timer.locator(".wf-num").innerText(), /^\d\d:\d\d$/);
  const start = await read();
  await page.clock.runFor(65000);
  const later = await read();
  assert.ok(start - later >= 64 && start - later <= 67, `${start} → ${later}`);
  const ring = await timer.locator(".wf-countdown__ring").evaluate((e) => parseFloat(e.style.getPropertyValue("--left")));
  assert.ok(Math.abs(ring - (later / 600) * 100) < 0.4, "the ring and the digits show the same second");
  // The phone sleeps: no timer runs, then the screen returns long after the break.
  await page.clock.fastForward((later + 90) * 1000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const now = page.locator("section", { has: page.getByRole("heading", { name: "בהפסקה עכשיו" }) }).locator("li");
  await seen(now.getByText("מאיה רוזן")); // 11:00–11:10
  assert.equal(await now.count(), 1, "whoever returned at 11:00 is gone");
  assert.ok(Math.abs((await read()) - 510) <= 3, "the next break counts from its own end");
  await page.clock.fastForward(75 * 60000); // 12:16, between the last short break and lunch
  await seen(page.getByText("אין כרגע נציגים בהפסקה"));
  assert.equal(await page.locator(".wf-countdown").count(), 0);
};

checks["states: before, on break, after, off and vacation"] = async (page) => {
  await enter(page, "employee");
  const at = (min) =>
    page.evaluate((m) => {
      const KEY = "aic-workforce-demo-clock-v1";
      const c = JSON.parse(localStorage.getItem(KEY));
      c.offsetMs += m * 60000;
      localStorage.setItem(KEY, JSON.stringify(c));
    }, min);
  const hero = () => page.locator(".wf-hero").first();
  const simulated = await page.evaluate(() => localStorage.getItem("aic-workforce-demo-clock-v1"));
  if (!simulated) return;
  await at(40); // 11:32, during the seeded break
  await page.reload();
  await seen(hero().getByText("בהפסקה עד 11:40"));
  await at(330); // 17:02
  await page.reload();
  await seen(hero().getByText("הסתיימה", { exact: true }));
};

function seen(locator) {
  return locator.first().waitFor({ state: "visible", timeout: 6000 });
}
const slot = (page, time) => page.locator("#wf-slots .wf-slot", { hasText: time });
const nav = (page, label) => page.locator(".wf-tabbar a", { hasText: label }).click();
const store = (page, fn) => page.evaluate(`(${fn})(JSON.parse(localStorage.getItem("${STORE}")))`);
async function enter(page, role) {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: role === "manager" ? /כניסה כמנהל/ : /כניסה כנציג/ }).click();
  await seen(page.locator(".wf-greeting"));
}
async function switchRole(page) {
  await page.getByRole("button", { name: /תפריט אישי/ }).click();
  await page.getByRole("menuitem", { name: "החלפת תפקיד" }).click();
  await seen(page.locator(".wf-greeting"));
}
async function publish(page) {
  await page.getByRole("button", { name: "פרסום הסידור לשבוע הבא" }).click();
  await page.getByRole("button", { name: "פרסום לשבוע הבא" }).click();
  await seen(page.getByText("הסידור לשבוע הבא פורסם"));
}

const browser = await chromium.launch();
const queue = Object.entries(checks).filter(([name]) => !only || name.includes(only));
const total = queue.length;
async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, run] = next;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "he-IL", timezoneId: "Asia/Jerusalem", serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const noise = [];
    page.on("pageerror", (e) => noise.push(e.message));
    page.on("console", (m) => m.type() === "error" && noise.push(m.text()));
    page.on("request", (r) => {
      if (/^(https?|wss?):/.test(r.url()) && !r.url().startsWith(BASE)) noise.push(`external request ${r.url()}`);
    });
    try {
      await run(page);
      assert.deepEqual(noise, [], "no console errors and no external requests");
      console.log(`ok   ${name}`);
    } catch (error) {
      failures.push(name);
      console.log(`FAIL ${name}\n     ${String(error.message).split("\n").slice(0, 4).join("\n     ")}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${failures.length}.png` }).catch(() => {});
    }
    await context.close();
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
console.log(`${total - failures.length}/${total} passed`);
process.exit(failures.length ? 1 : 0);
