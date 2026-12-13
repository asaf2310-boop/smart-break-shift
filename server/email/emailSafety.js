/**
 * Safety helpers for /api/send-email: link-host allowlist, HTML sanitizer for the legacy
 * raw-HTML path, and header-injection guards.
 */

export const RUSTDESK_LINK_HOST = "rustdesk.com";

const DANGEROUS_BLOCK_TAGS = [
  "script",
  "style",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "form",
  "svg",
  "math",
  "template",
  "noscript",
  "textarea",
  "select",
  "button",
  "video",
  "audio",
];
const DANGEROUS_VOID_TAGS = ["input", "link", "base", "frame", "embed", "source", "track", "param"];
const URL_ATTRS = ["href", "src", "action", "formaction", "background", "poster", "lowsrc", "dynsrc", "xlink:href", "srcset", "data"];

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** True if value contains CR/LF/NUL (header injection). */
export function hasHeaderInjection(value) {
  return /[\r\n\0]/.test(String(value ?? ""));
}

function hostFromUrlish(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Hosts that links inside outgoing emails may point to: this deployment's host, the configured
 * public app URL(s), EMAIL_ALLOWED_LINK_HOSTS (comma-separated) and rustdesk.com.
 */
export function getAllowedEmailLinkHosts(req) {
  const hosts = new Set([RUSTDESK_LINK_HOST]);
  const reqHost = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  if (typeof reqHost === "string") {
    const h = hostFromUrlish(reqHost.split(",")[0]);
    if (h) hosts.add(h);
  }
  for (const envName of ["VITE_APP_URL", "APP_URL", "PUBLIC_APP_URL"]) {
    const h = hostFromUrlish(process.env[envName]);
    if (h) hosts.add(h);
  }
  String(process.env.EMAIL_ALLOWED_LINK_HOSTS || "")
    .split(",")
    .map((v) => hostFromUrlish(v))
    .filter(Boolean)
    .forEach((h) => hosts.add(h));
  return hosts;
}

function isLocalHostname(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** https link (http only for localhost) whose hostname is in `hosts` (exact match). */
export function isAllowedEmailLink(value, hosts) {
  let url;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    return false;
  }
  const hostname = url.hostname.toLowerCase();
  if (url.username || url.password) return false;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHostname(hostname))) {
    return false;
  }
  return hosts.has(hostname);
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16) || 0x20))
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(Number(dec) || 0x20))
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "")
    .replace(/&newline;/gi, "")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function normalizedUrlValue(raw) {
  // Browsers ignore whitespace/control chars inside the scheme ("java\tscript:").
  // eslint-disable-next-line no-control-regex
  return decodeEntities(raw).replace(/[\u0000- \u007f]+/g, "").toLowerCase();
}

function attrValue(match) {
  const m = match.match(/=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
}

/**
 * Strip dangerous HTML (scripts, styles, frames, forms, embeds, event handlers, javascript:/
 * vbscript:/data: URLs, meta refresh, CSS expressions). Regex-based on purpose: the output
 * is an email body (not rendered by us), and every remaining link is then host-allowlisted.
 * @returns {string}
 */
export function sanitizeEmailHtml(html) {
  let out = String(html || "");
  // Comments / CDATA / processing instructions can hide markup from naive filters.
  out = out.replace(/<!--[\s\S]*?(?:-->|$)/g, "").replace(/<!\[CDATA\[[\s\S]*?(?:\]\]>|$)/gi, "");
  out = out.replace(/<\?[\s\S]*?(?:\?>|$)/g, "");

  for (let pass = 0; pass < 5; pass += 1) {
    const before = out;
    for (const tag of DANGEROUS_BLOCK_TAGS) {
      out = out.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, "gi"), "");
      out = out.replace(new RegExp(`<\\/?${tag}\\b[^>]*>?`, "gi"), "");
    }
    for (const tag of DANGEROUS_VOID_TAGS) {
      out = out.replace(new RegExp(`<\\/?${tag}\\b[^>]*>?`, "gi"), "");
    }
    // <meta http-equiv="refresh"> etc. (charset/viewport meta are harmless)
    out = out.replace(/<meta\b[^>]*http-equiv[^>]*>/gi, "");
    if (out === before) break;
  }

  // Event handler attributes (onclick=, onerror=, …) and other script-bearing attributes.
  out = out.replace(/[\s/]+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(/[\s/]+(?:srcdoc|formaction|action)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Dangerous URL schemes in URL-bearing attributes.
  const urlAttrRe = new RegExp(
    `([\\s/]+)(${URL_ATTRS.map((a) => a.replace(":", "\\:")).join("|")})\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`,
    "gi"
  );
  out = out.replace(urlAttrRe, (match, lead, name) => {
    const v = normalizedUrlValue(attrValue(match));
    if (/^(?:javascript|vbscript|data|file|blob):/.test(v) || v.includes("javascript:")) {
      return `${lead}${name}="#"`;
    }
    return match;
  });

  // CSS that can execute or fetch (expression(), url(javascript:), behaviors, imports).
  out = out.replace(/[\s/]+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (match) => {
    const v = normalizedUrlValue(attrValue(match));
    if (/expression\(|javascript:|vbscript:|url\(|behavior:|-moz-binding|@import/.test(v)) return "";
    return match;
  });

  return out;
}

/** All link-like URLs in sanitized HTML (href/src/… attributes). */
export function extractHtmlLinks(html) {
  const links = [];
  const re = new RegExp(
    `[\\s/](?:${URL_ATTRS.map((a) => a.replace(":", "\\:")).join("|")})\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`,
    "gi"
  );
  for (const match of String(html || "").matchAll(re)) {
    links.push(decodeEntities(attrValue(match[0])).trim());
  }
  return links;
}

/** URL-looking substrings in plain text (http(s)://… and www.…). */
export function extractTextLinks(text) {
  const out = [];
  for (const m of String(text || "").matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"'()]+/gi)) {
    const v = m[0].replace(/[.,;:!?»”]+$/, "");
    out.push(/^www\./i.test(v) ? `https://${v}` : v);
  }
  return out;
}

/**
 * Every link in html/text must be an allowed host (or an in-page "#" anchor / mailto: to the
 * recipient-safe scheme). Returns the first disallowed link, or null.
 */
export function findDisallowedEmailLink({ html, text }, hosts) {
  for (const link of extractHtmlLinks(html)) {
    if (!link || link === "#") continue;
    if (/^mailto:/i.test(link)) continue;
    if (!isAllowedEmailLink(link, hosts)) return link;
  }
  for (const link of extractTextLinks(text)) {
    if (!isAllowedEmailLink(link, hosts)) return link;
  }
  for (const link of extractTextLinks(String(html || "").replace(/<[^>]*>/g, " "))) {
    if (!isAllowedEmailLink(decodeEntities(link), hosts)) return link;
  }
  return null;
}

/**
 * Validate EMAIL_FROM ("addr@domain" or "Name <addr@domain>"). Returns the value or null
 * when it contains header-injection characters or is malformed. The sender is always taken
 * from the server env — never from the request.
 */
export function parseConfiguredFrom(value) {
  const from = String(value || "").trim();
  if (!from || hasHeaderInjection(from)) return null;
  const angle = from.match(/^([^<>]*)<([^<>\s]+@[^<>\s]+)>$/);
  if (angle) {
    const name = angle[1].trim().replace(/^"|"$/g, "");
    if (/[<>@"]/.test(name)) return null;
    return from;
  }
  if (/^[^<>\s@]+@[^<>\s@]+$/.test(from)) return from;
  return null;
}
