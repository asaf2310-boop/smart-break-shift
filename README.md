# Smart Break Shift

מערכת לניהול הפסקות, אילוצי משמרות, חופשים ושיבוץ שבועי במוקד.

## Cursor Agent Skills

סקילס לסוכן AI ב-`.cursor/skills/` (Skills IL + פרויקט). רשימה ומתי להפעיל: [`.cursor/skills/README.md`](.cursor/skills/README.md). מוקד UX: `smart-break-shift-ux`, דומיין מוקד: `call-center-hebrew`, דמו/פריסה: `smart-break-shift-demo`.

## Backend

המערכת אינה תלויה בשירות חיצוני ייעודי. יש שני מצבי עבודה:

- `Supabase` לפרודקשן.
- `VITE_DEMO_MODE=true` לסביבת דמו עם נתונים פיקטיביים ב־localStorage.

## הרצה מקומית

**דמו** (נתונים פיקטיביים):

```powershell
powershell -ExecutionPolicy Bypass -File .\preview-shell.ps1
```

**לייב** (אותם נתונים כמו ב-Vercel / Supabase):

```powershell
# 1. צור .env.local לפי .env.live.example (מפתחות מ-Vercel)
# 2. הרץ:
powershell -ExecutionPolicy Bypass -File .\preview-live.ps1
```

```powershell
npm install
npm run dev
```

קובץ `.env.local` לפרודקשן/בדיקות מול Supabase:

```env
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=...
```

קובץ `.env.local` לדמו מקומי:

```env
VITE_DEMO_MODE=true
```

## מצגות הדרכה (PDF → מצגת אוטומטית)

- **נציגים:** `/training` — לחיצה על מפגש פותחת מצגת מעוצבת (כל עמוד PDF = שקף).
- **מנהל:** `/admin/training` — העלאת PDF לכל מפגש (מזהה יציב ב-`trainingCourseTemplate.json`).
- **אחסון:** Supabase bucket `training-docs` (מומלץ בפרודקשן) או `public/training/slides/{sessionId}.pdf` או IndexedDB מקומי לבדיקות.
- **PowerPoint:** יש לייצא ל-PDF לפני העלאה — אין המרה בדפדפן.

ב-Supabase צרו bucket ציבורי לקריאה `training-docs` — [`docs/TRAINING_STORAGE_SETUP.md`](docs/TRAINING_STORAGE_SETUP.md) או הריצו [`supabase/training_docs_storage.sql`](supabase/training_docs_storage.sql).

## סוכן AI

ראו [`AI_AGENT_README.md`](AI_AGENT_README.md). משתני סביבה ב-Vercel: `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

## פריסה

**שני פרויקטי Vercel מומלצים** (דמו + פרודקשן) על אותו repo `asaf2310-boop/smart-break-shift` — ההפרדה היא במשתני סביבה בזמן build, לא בשני repos. פירוט מלא: [`docs/DEMO_VS_PRODUCTION.md`](docs/DEMO_VS_PRODUCTION.md).

| פרויקט | `VITE_DEMO_MODE` (Production) | חובה גם |
|--------|-------------------------------|---------|
| **smart-break-shift** (לייב) | **לא** — אל תגדיר `true` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| **smart-break-shift-demo** (הדגמה) | `true` | אופציונלי |

אחרי שינוי משתני `VITE_*` ב-Vercel — חובה **Redeploy** (הערכים נכנסים רק ב-build חדש).

צ'קליסט מיתוג בפרודקשן (בלי דמו): [`docs/DEPLOY_BRAND_CHECKLIST.md`](docs/DEPLOY_BRAND_CHECKLIST.md).

## אפליקציה במסך הבית (Android + iPhone) — מומלץ

האתר הוא Web App שניתן להתקין במסך הבית בלי חנות ובלי APK:

- **Android (Chrome / Samsung):** בפתיחת האתר מופיע באנר „הוספה למסך הבית" עם כפתור **התקנה** (או תפריט ⋮ ← „התקנת אפליקציה").
- **iPhone / iPad (Safari):** כפתור שיתוף ← „הוספה למסך הבית". הבאנר באתר מציג את ההוראות.
- נפתח במסך מלא עם אייקון משלו. המניפסט וה-Service Worker נוצרים ב-build (`scripts/pwaPlugin.mjs`), השם לפי `VITE_APP_TITLE`.

**גרסת הלקוח (הפסקות + משמרות, דמו):** https://demo.allincenter.co.il — פרויקט Vercel `allincenter-shifts` עם `VITE_DEMO_MODE=true`, `VITE_ENABLED_MODULES=breaks,shifts`. מתעדכן אוטומטית בכל push ל-main.

### מהדורת הדגמה: משמרות והפסקות

כש-`VITE_DEMO_MODE=true` וגם `VITE_ENABLED_MODULES` כולל רק `breaks` ו/או `shifts`, ה-build מחליף את `src/App.jsx` ב-`src/workforce/WorkforceRoot.jsx` (ראו `scripts/workforceEdition.mjs`). בכל build אחר, כולל פרודקשן, הקוד הזה לא נכנס ל-bundle.

- הנתונים בדויים ונשמרים בדפדפן בלבד (localStorage). SMS הוא הדמיה.
- בימים א׳–ה׳ בין 10:30 ל-13:15 (שעון ישראל) הדמו רץ בזמן אמת. בשאר הזמן מוצג "שעון הדגמה" שמתחיל ב-10:52.
- בדיקות קצה לקצה (דורש Playwright מותקן):

```bash
VITE_DEMO_MODE=true VITE_ENABLED_MODULES=breaks,shifts npm run build
npx vite preview --port 4173 &
node scripts/e2e-workforce-demo.mjs http://localhost:4173
```

יומן הביקורת בדמו (`/admin/security-audit`) נשמר בדפדפן בלבד ומציג רק פעולות של הפסקות, משמרות וצוות. אחרי שינוי לוגו יש להריץ `node scripts/render-workforce-splash.mjs` כדי לרענן את מסכי הפתיחה של iPhone ו־iPad.

## אפליקציית Android (APK) — הדגמה ללקוח

ה-APK עוטף את אותה אפליקציית ווב עם Capacitor, במצב **דמו** (נתונים פיקטיביים שנשמרים במכשיר בלבד — בלי Supabase ובלי נתוני פרודקשן).

**כניסה:** בוחרים תפקיד במסך הפתיחה (נציג או מנהל). אין צורך בפרטי התחברות.

**בנייה:** דרוש JDK 21 ו-Android SDK (משתנה `ANDROID_HOME` או `android/local.properties`).

```powershell
npm install
npm run build:apk
# התוצר: release/AllinCenter-demo.apk
```

- הגדרות build: `.env.apk` (מצב דמו). קונפיגורציה: `capacitor.config.json`, פרויקט נייטיב: `android/`.
- חתימה: אם קיים `android/keystore.properties` (storeFile, storePassword, keyAlias, keyPassword) — חתימת release; אחרת חתימת debug (מתאים להתקנה ידנית/הדגמה, לא ל-Google Play).
- בסביבת הדמו שליחת SMS/מייל, סוכן AI ושיחות טלפון הם סימולציה.

### גרסת מוצר מוגבלת (`VITE_ENABLED_MODULES`)

משתנה build שמגביל אילו מודולים קיימים באפליקציה (רשימה מופרדת בפסיקים). כשהוא ריק — כל המודולים זמינים (ההרשאות לכל נציג נקבעות כרגיל). כשהוא מוגדר — מודולים שלא ברשימה מוסתרים מהניווט, מהדשבורד ומהאדמין, והנתיבים שלהם מפנים לדף הבית.

- ערכים: מזהי המודולים מ-`src/constants/agentModules.js` (למשל `breaks`, `shifts`, `crm`, `knowledge_guide`, `ai_agent`, `internal_chat`...) ובנוסף `telephony` (וידג'ט החייגן).
- ה-APK הנוכחי ללקוח: `VITE_ENABLED_MODULES=breaks,shifts` (ב-`.env.apk`) — הפסקות ומשמרות בלבד. סקריפט ה-build מסיר גם את סרטוני המדריכים מה-APK.

### מפתח החתימה

`android/allincenter-release.jks` + `android/keystore.properties` לא נשמרים ב-git. **שמרו אותם בגיבוי** — עדכון לאפליקציה שכבר מותקנת אצל הלקוח חייב להיחתם באותו מפתח.

## הגירות מסד נתונים (Supabase) — אבטחה

יש להריץ לפי הסדר ב-SQL Editor, **לפני** פריסת הקוד החדש לפרודקשן.

> סטטוס (דצמבר 2026): phase23, phase24, phase25, phase26 הורצו על פרודקשן. phase27 כבר תואם את המצב הקיים.
> משתני Vercel שהוגדרו בפרויקט `smart-break-shift-2phm`: `PASSWORD_RESET_CODE_SECRET`, `WEBRTC_JOIN_SECRET`, `SIP_TOKEN_SECRET`, `EMAIL_ALLOW_RAW_HTML=false`.

1. `supabase/security_phase23_password_reset_codes.sql` — טבלת קודי איפוס סיסמה (חובה: בלעדיה "שכחתי סיסמה" לא זמין).
2. `supabase/security_phase25_break_capacity_lock.sql` — מגבלת תפוסה להפסקות עם נעילה (הטריגר חסר כרגע בפרודקשן).
3. `supabase/security_phase26_support_session_agent_id.sql` — בעלות על סשן תמיכה לפי משתמש מחובר.
4. `supabase/security_phase27_storage_limits.sql` — מגבלות גודל/סוג בבאקטים.
5. `supabase/security_phase24_agents_anon_lookup.sql` — מוסיף RPC `agent_login_hint` ומסיר את מדיניות הקריאה האנונימית (לאנונימי כבר אין הרשאת SELECT בפועל, כך שזה בטוח בכל שלב).
6. `supabase/security_phase28_agents_directory.sql` — נציג רגיל רואה רק את הרשומה שלו (בלי טלפון/אימייל של אחרים); מנהל רואה הכל; שמות ל-CRM דרך `agent_directory()`.

משתני סביבה חדשים ב-Vercel: `PASSWORD_RESET_CODE_SECRET`, `WEBRTC_JOIN_SECRET`, `TURN_SECRET` (אם יש שרת TURN), `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (rate limit), `SIP_TOKEN_SECRET`, `EMAIL_FROM`. אחרי הפריסה: `EMAIL_ALLOW_RAW_HTML=false`.
