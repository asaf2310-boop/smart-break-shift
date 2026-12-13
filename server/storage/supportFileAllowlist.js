/** Allowed support-session file types (server + keep in sync with src/lib/supportFileAllowlist.js). */

import { validateSupportZipBuffer, SUPPORT_ZIP_MAX_COMPRESSED_BYTES } from "./supportZipValidation.js";

export { SUPPORT_ZIP_MAX_COMPRESSED_BYTES };

export const SUPPORT_FILE_ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".heic",
  ".heif",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
  ".zip",
]);

export const SUPPORT_FILE_ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "application/zip",
  "application/x-zip-compressed",
]);

/** Max support-file size — keep in sync with MAX_SUPPORT_FILE_BYTES (client) and bucket file_size_limit. */
export const SUPPORT_FILE_MAX_BYTES = 20 * 1024 * 1024;

/** MIME types accepted per extension (lenient where browsers/OSes differ, e.g. CSV on Windows). */
const MIME_BY_EXTENSION = {
  ".pdf": ["application/pdf"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".heic": ["image/heic", "image/heif"],
  ".heif": ["image/heif", "image/heic"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xls": ["application/vnd.ms-excel"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  ".txt": ["text/plain"],
  ".zip": ["application/zip", "application/x-zip-compressed"],
};

/**
 * Stricter checks for the signed-URL upload path, where the server never sees the bytes:
 * the declared MIME must be a concrete allowed type that matches the extension (the client
 * PUTs with this Content-Type, and the bucket's allowed_mime_types enforces it), and a
 * declared size must be within the limit (bucket file_size_limit enforces the actual size).
 */
export function validateSupportSignedUploadRequest({ extension, mimeType, fileSizeBytes } = {}) {
  const ext = String(extension || "").toLowerCase();
  const mime = String(mimeType || "").trim().toLowerCase().split(";")[0].trim();
  const allowedForExt = MIME_BY_EXTENSION[ext];
  if (!allowedForExt) {
    return { ok: false, error: "unsupported_type", message: "סוג קובץ לא נתמך" };
  }
  if (!mime || mime === "application/octet-stream" || !allowedForExt.includes(mime)) {
    return {
      ok: false,
      error: "unsupported_mime",
      message: "סוג התוכן של הקובץ אינו תואם לסיומת או אינו מותר",
    };
  }
  if (fileSizeBytes != null && fileSizeBytes !== "") {
    const size = Number(fileSizeBytes);
    if (!Number.isFinite(size) || size < 0) {
      return { ok: false, error: "invalid_size", message: "גודל קובץ לא תקין" };
    }
    if (size === 0) {
      return { ok: false, error: "empty_file", message: "הקובץ ריק" };
    }
    if (size > SUPPORT_FILE_MAX_BYTES) {
      return { ok: false, error: "file_too_large", message: "הקובץ גדול מדי — מקסימום 20MB" };
    }
  }
  return { ok: true, mimeType: mime };
}

const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".svg",
  ".js",
  ".mjs",
  ".exe",
  ".bat",
  ".cmd",
  ".msi",
  ".scr",
  ".php",
  ".sh",
  ".ps1",
]);

function extensionFromName(fileName) {
  const base = String(fileName || "").trim().toLowerCase();
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot);
}

function extensionFromPath(storagePath) {
  const fileName = String(storagePath || "").split("/").pop() || "";
  return extensionFromName(fileName);
}

export function validateSupportFileType({ fileName, storagePath, mimeType } = {}) {
  const ext = extensionFromName(fileName) || extensionFromPath(storagePath);
  if (!ext) {
    return { ok: false, error: "missing_extension", message: "לקובץ חייבת להיות סיומת מוכרת" };
  }
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { ok: false, error: "blocked_type", message: "סוג קובץ זה אינו מותר להעלאה" };
  }
  if (!SUPPORT_FILE_ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: "unsupported_type",
      message: "סוג קובץ לא נתמך — PDF, תמונות, Office, CSV, TXT או ZIP",
    };
  }

  const mime = String(mimeType || "").trim().toLowerCase();
  if (mime && mime !== "application/octet-stream" && !SUPPORT_FILE_ALLOWED_MIME_TYPES.has(mime)) {
    return { ok: false, error: "unsupported_mime", message: "סוג התוכן של הקובץ אינו מותר" };
  }

  return { ok: true, extension: ext };
}

function bufferStartsWith(buf, bytes) {
  if (!buf || buf.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buf[i] !== bytes[i]) return false;
  }
  return true;
}

function bufferStartsWithAscii(buf, text) {
  return bufferStartsWith(buf, Buffer.from(text, "ascii"));
}

const MAGIC_BYTE_CHECKS = {
  ".pdf": (buf) => bufferStartsWithAscii(buf, "%PDF"),
  ".png": (buf) => bufferStartsWith(buf, [0x89, 0x50, 0x4e, 0x47]),
  ".jpg": (buf) => bufferStartsWith(buf, [0xff, 0xd8, 0xff]),
  ".jpeg": (buf) => bufferStartsWith(buf, [0xff, 0xd8, 0xff]),
  ".gif": (buf) => bufferStartsWithAscii(buf, "GIF8"),
  ".webp": (buf) =>
    buf.length >= 12 &&
    bufferStartsWithAscii(buf, "RIFF") &&
    bufferStartsWithAscii(buf.subarray(8, 12), "WEBP"),
  ".doc": (buf) => bufferStartsWith(buf, [0xd0, 0xcf, 0x11, 0xe0]),
  ".xls": (buf) => bufferStartsWith(buf, [0xd0, 0xcf, 0x11, 0xe0]),
  ".docx": (buf) => bufferStartsWith(buf, [0x50, 0x4b, 0x03, 0x04]),
  ".xlsx": (buf) => bufferStartsWith(buf, [0x50, 0x4b, 0x03, 0x04]),
  ".zip": (buf) =>
    bufferStartsWith(buf, [0x50, 0x4b, 0x03, 0x04]) ||
    bufferStartsWith(buf, [0x50, 0x4b, 0x05, 0x06]) ||
    bufferStartsWith(buf, [0x50, 0x4b, 0x07, 0x08]),
  ".heic": (buf) =>
    buf.length >= 12 &&
    bufferStartsWithAscii(buf.subarray(4), "ftyp") &&
    (bufferStartsWithAscii(buf.subarray(8), "heic") ||
      bufferStartsWithAscii(buf.subarray(8), "heix") ||
      bufferStartsWithAscii(buf.subarray(8), "mif1")),
  ".heif": (buf) =>
    buf.length >= 12 &&
    bufferStartsWithAscii(buf.subarray(4), "ftyp") &&
    (bufferStartsWithAscii(buf.subarray(8), "heic") ||
      bufferStartsWithAscii(buf.subarray(8), "heix") ||
      bufferStartsWithAscii(buf.subarray(8), "mif1")),
};

/**
 * Magic-byte + ZIP structure validation when buffer is available (direct upload).
 */
export function validateSupportFileContent({ extension, buffer } = {}) {
  const ext = String(extension || "").toLowerCase();
  if (!buffer?.length) {
    return { ok: true, skipped: true };
  }

  const magicCheck = MAGIC_BYTE_CHECKS[ext];
  if (magicCheck && !magicCheck(buffer)) {
    return {
      ok: false,
      error: "magic_mismatch",
      message: "תוכן הקובץ אינו תואם לסיומת",
    };
  }

  if (ext === ".zip") {
    return validateSupportZipBuffer(buffer);
  }

  return { ok: true };
}
