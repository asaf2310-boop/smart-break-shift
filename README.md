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

## אפליקציית Android (APK) — הדגמה ללקוח

ה-APK עוטף את אותה אפליקציית ווב עם Capacitor, במצב **דמו** (נתונים פיקטיביים שנשמרים במכשיר בלבד — בלי Supabase ובלי נתוני פרודקשן).

**משתמשי בדיקה (מצב דמו בלבד):**

| תפקיד | אימייל | סיסמה |
|-------|--------|-------|
| מנהל | `admin@demo.local` | `Demo-Admin-2026` |
| נציג | `agent@demo.local` | `Demo-Agent-2026` |

**בנייה:** דרוש JDK 21 ו-Android SDK (משתנה `ANDROID_HOME` או `android/local.properties`).

```powershell
npm install
npm run build:apk
# התוצר: release/AllinCenter-demo.apk
```

- הגדרות build: `.env.apk` (מצב דמו). קונפיגורציה: `capacitor.config.json`, פרויקט נייטיב: `android/`.
- חתימה: אם קיים `android/keystore.properties` (storeFile, storePassword, keyAlias, keyPassword) — חתימת release; אחרת חתימת debug (מתאים להתקנה ידנית/הדגמה, לא ל-Google Play).
- בסביבת הדמו שליחת SMS/מייל, סוכן AI ושיחות טלפון הם סימולציה.
