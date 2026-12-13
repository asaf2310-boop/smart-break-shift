-- =============================================================================
-- שלב 27 — מגבלות Storage ברמת bucket (MIME + גודל)
-- =============================================================================
-- הרץ ב-Supabase → SQL Editor (בטוח להרצה חוזרת).
--
-- למה: העלאה דרך signed upload URL (קבצים שאינם ZIP, והקלטות) לא עוברת דרך השרת,
-- ולכן השרת לא רואה את התוכן. ה-bucket חייב לאכוף בעצמו סוג תוכן וגודל.
--   • support-files: רק MIME מה-allowlist (server/storage/supportFileAllowlist.js), עד 20MB
--   • screen-recordings: רק וידאו webm/matroska, עד 200MB
--   • שני ה-buckets נשארים פרטיים (public = false)
-- =============================================================================

begin;

update storage.buckets
set
  public = false,
  file_size_limit = 20971520, -- 20 MB (MAX_SUPPORT_FILE_BYTES / SUPPORT_FILE_MAX_BYTES)
  allowed_mime_types = array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'text/plain',
    'application/zip',
    'application/x-zip-compressed'
  ]::text[]
where id = 'support-files';

update storage.buckets
set
  public = false,
  file_size_limit = 209715200, -- 200 MB
  allowed_mime_types = array['video/webm', 'video/x-matroska']::text[]
where id = 'screen-recordings';

commit;

-- בדיקה:
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id in ('support-files', 'screen-recordings');
