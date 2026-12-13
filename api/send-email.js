/** Vercel serverless — שליחת מייל דרך Resend (מפתח ב-process.env בלבד) */

import { verifyBearerAgent } from "../server/agent/agentAuthService.js";
import {
  checkRateLimitHybrid,
  getClientIp,
  getRateLimitKey,
  recordRateLimitHybrid,
} from "../server/http/rateLimit.js";
import {
  findDisallowedEmailLink,
  getAllowedEmailLinkHosts,
  parseConfiguredFrom,
  sanitizeEmailHtml,
} from "../server/email/emailSafety.js";
import { renderEmailTemplate } from "../server/email/emailTemplates.js";

const RESEND_URL = "https://api.resend.com/emails";
const EMAIL_RE =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const RATE_LIMIT_MAX_DEFAULT = 10;
const RATE_LIMIT_MAX_DEMO = 100;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const DEMO_HOST_SUFFIXES = ["smart-break-shift-demo.vercel.app"];
const rateByIp = new Map();
const rateByUser = new Map();

/**
 * Legacy path: client-supplied subject/html/text (sanitized + link-allowlisted).
 * Set EMAIL_ALLOW_RAW_HTML=false once all callers use `template`.
 */
function rawHtmlAllowed() {
  const raw = String(process.env.EMAIL_ALLOW_RAW_HTML ?? "true").trim().toLowerCase();
  return raw !== "false" && raw !== "0";
}

/** Per-agent hourly cap (defaults to the per-IP cap). */
function getUserRateLimitMax(req) {
  const envMax = parseInt(process.env.EMAIL_USER_RATE_LIMIT_MAX || "", 10);
  if (!Number.isNaN(envMax) && envMax > 0) return envMax;
  return getRateLimitMax(req);
}

function rateLimitedResponse(res, req, rateCheck, limit, scope) {
  const minutes = Math.max(1, Math.ceil(rateCheck.retryAfterSec / 60));
  res.setHeader("Retry-After", String(Math.max(1, rateCheck.retryAfterSec || 1)));
  return json(
    res,
    429,
    {
      error: "rate_limited",
      code: "rate_limited",
      scope,
      message: `יותר מדי בקשות שליחה (${limit} לשעה) — נסו שוב בעוד כ-${minutes} דקות`,
      retryAfterSec: rateCheck.retryAfterSec,
      limit,
    },
    req
  );
}

function isDemoDeployment(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return DEMO_HOST_SUFFIXES.some((h) => host === h || host.endsWith(`.${h}`));
}

function getRateLimitMax(req) {
  const envMax = parseInt(process.env.EMAIL_RATE_LIMIT_MAX || "", 10);
  if (!Number.isNaN(envMax) && envMax > 0) return envMax;
  return isDemoDeployment(req) ? RATE_LIMIT_MAX_DEMO : RATE_LIMIT_MAX_DEFAULT;
}

function getSiteOrigin(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!host || Array.isArray(host)) return null;
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto =
    (typeof protoHeader === "string" ? protoHeader.split(",")[0] : null) ||
    (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function isSameOrigin(req) {
  const siteOrigin = getSiteOrigin(req);
  if (!siteOrigin) return false;
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin === siteOrigin) return true;
  const referer = req.headers.referer;
  if (typeof referer === "string" && referer.startsWith(siteOrigin)) return true;
  return false;
}

function corsHeaders(req) {
  const siteOrigin = getSiteOrigin(req);
  const origin = req.headers.origin;
  if (siteOrigin && typeof origin === "string" && origin === siteOrigin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      Vary: "Origin",
    };
  }
  return { Vary: "Origin" };
}

function json(res, status, body, req) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  Object.entries(corsHeaders(req)).forEach(([k, v]) => res.setHeader(k, v));
  res.end(JSON.stringify(body));
}

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_HTML_CHARS = 200_000;
const MAX_TEXT_CHARS = 100_000;

function maskEmailForLog(email) {
  const [local, domain] = String(email || "").split("@");
  if (!domain) return "***";
  return `${String(local || "").slice(0, 2)}***@${domain}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on("data", (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        chunks.length = 0;
        reject(new Error("body_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("invalid_json"));
      }
    });
    req.on("error", reject);
  });
}

function isValidEmail(value) {
  const email = String(value || "").trim();
  if (!email || email.length > 254) return false;
  return EMAIL_RE.test(email);
}

/** מחלץ הודעת שגיאה מ-Resend (מבנים שונים ב-API) */
function parseResendError(data, httpStatus) {
  if (!data || typeof data !== "object") {
    return {
      message: `Resend error (${httpStatus})`,
      resendStatus: httpStatus,
      resendName: null,
    };
  }
  const nested = data.error;
  let message =
    (typeof data.message === "string" && data.message) ||
    (typeof nested === "string" && nested) ||
    (nested && typeof nested === "object" && nested.message) ||
    null;
  if (!message && Array.isArray(data.errors) && data.errors.length > 0) {
    message = data.errors
      .map((e) => (typeof e === "string" ? e : e?.message))
      .filter(Boolean)
      .join("; ");
  }
  if (!message) {
    message = `Resend error (${httpStatus})`;
  }
  const resendName =
    (typeof data.name === "string" && data.name) ||
    (nested && typeof nested === "object" && nested.name) ||
    null;
  return { message, resendStatus: httpStatus, resendName };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    if (!isSameOrigin(req)) {
      return json(res, 403, { error: "forbidden" }, req);
    }
    res.statusCode = 204;
    Object.entries(corsHeaders(req)).forEach(([k, v]) => res.setHeader(k, v));
    res.end();
    return;
  }

  if (req.method !== "POST") {
    return json(res, 405, { error: "method_not_allowed" }, req);
  }

  if (!isSameOrigin(req)) {
    return json(res, 403, { error: "forbidden", message: "CORS: same origin only" }, req);
  }

  const agentAuth = await verifyBearerAgent(req);
  if (!agentAuth?.agent) {
    return json(res, 401, { error: "unauthorized", message: "נדרשת התחברות נציג לשליחת מייל" }, req);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const rawFrom = String(process.env.EMAIL_FROM || "").trim();
  if (!apiKey || !rawFrom) {
    return json(
      res,
      503,
      {
        code: "email_not_configured",
        error: "שירות המייל לא מוגדר",
        message:
          "הגדירו RESEND_API_KEY ו-EMAIL_FROM ב-Vercel (או .env.local עם vercel dev) ופרסמו מחדש.",
      },
      req
    );
  }

  // Sender comes from server env only; reject a malformed/injectable EMAIL_FROM.
  const from = parseConfiguredFrom(rawFrom);
  if (!from) {
    console.error("[send-email] EMAIL_FROM is malformed (expected addr@domain or Name <addr@domain>)");
    return json(
      res,
      503,
      { code: "email_misconfigured", error: "email_misconfigured", message: "EMAIL_FROM לא תקין בשרת" },
      req
    );
  }

  const ip = getClientIp(req);
  const rateLimitMax = getRateLimitMax(req);
  const rateCheck = await checkRateLimitHybrid({
    prefix: "send_email",
    key: `ip:${ip}`,
    store: rateByIp,
    max: rateLimitMax,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!rateCheck.allowed) {
    return rateLimitedResponse(res, req, rateCheck, rateLimitMax, "ip");
  }

  // Per-agent limit — rotating IPs must not lift the cap for one account.
  const userRateLimitMax = getUserRateLimitMax(req);
  const userRateCheck = await checkRateLimitHybrid({
    prefix: "send_email_user",
    key: getRateLimitKey(req, agentAuth.agent.id),
    store: rateByUser,
    max: userRateLimitMax,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!userRateCheck.allowed) {
    return rateLimitedResponse(res, req, userRateCheck, userRateLimitMax, "user");
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return json(res, 400, { error: "invalid_json" }, req);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(res, 400, { error: "invalid_json" }, req);
  }

  // Single recipient only; the regex rejects CR/LF, commas and display names (header injection).
  const to = String(body.to || "").trim();
  if (!isValidEmail(to)) {
    return json(res, 400, { error: "invalid_email", message: "כתובת מייל לא תקינה" }, req);
  }

  // Client-supplied sender/headers are never honoured (from/reply_to/cc/bcc/headers are ignored).
  const allowedLinkHosts = getAllowedEmailLinkHosts(req);
  const template = typeof body.template === "string" ? body.template.trim() : "";
  let subject;
  let html;
  let text;

  if (template) {
    const rendered = renderEmailTemplate(template, body.data, {
      agentName: agentAuth.agent.displayName || "",
      allowedLinkHosts,
    });
    if (!rendered.ok) {
      return json(res, 400, { error: rendered.error, code: rendered.error, message: rendered.message }, req);
    }
    ({ subject, html, text } = rendered);
  } else {
    if (!rawHtmlAllowed()) {
      return json(
        res,
        400,
        { error: "template_required", code: "template_required", message: "נדרשת תבנית מייל מוכרת" },
        req
      );
    }
    subject = String(body.subject || "").trim();
    const rawHtml = String(body.html || "").trim();
    text = body.text != null ? String(body.text).trim() : undefined;

    // eslint-disable-next-line no-control-regex
    if (!subject || subject.length > 500 || /[\u0000-\u001f\u007f]/.test(subject)) {
      return json(res, 400, { error: "invalid_subject" }, req);
    }
    if (!rawHtml && !text) {
      return json(res, 400, { error: "missing_body" }, req);
    }
    if (rawHtml.length > MAX_HTML_CHARS || (text && text.length > MAX_TEXT_CHARS)) {
      return json(res, 413, { error: "body_too_large", message: "תוכן המייל ארוך מדי" }, req);
    }
    html = rawHtml ? sanitizeEmailHtml(rawHtml) : "";
    if (!html && !text) {
      return json(res, 400, { error: "missing_body" }, req);
    }
    const badLink = findDisallowedEmailLink({ html, text: `${subject}\n${text || ""}` }, allowedLinkHosts);
    if (badLink) {
      console.warn("[send-email] rejected link outside allowlist", {
        actorAgentId: agentAuth.agent.id,
        host: (() => {
          try {
            return new URL(badLink).hostname;
          } catch {
            return "invalid";
          }
        })(),
      });
      return json(
        res,
        400,
        {
          error: "link_not_allowed",
          code: "link_not_allowed",
          message: "המייל מכיל קישור שאינו לכתובת האפליקציה — שליחה נחסמה",
        },
        req
      );
    }
  }

  const payload = {
    from,
    to: [to],
    subject,
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
  };

  try {
    const resendRes = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const data = await resendRes.json().catch(() => ({}));
    if (!resendRes.ok) {
      const { message, resendStatus, resendName } = parseResendError(
        data,
        resendRes.status
      );
      const sandboxRecipient =
        resendStatus === 403 &&
        /testing emails|verify a domain|resend\.dev/i.test(String(message));
      console.error("[send-email] Resend rejected", {
        to: maskEmailForLog(to),
        from,
        resendStatus,
        resendName,
        message,
      });
      return json(
        res,
        502,
        {
          error: "send_failed",
          code: sandboxRecipient ? "resend_sandbox_recipient" : "send_failed",
          message,
          resendStatus,
          resendName,
        },
        req
      );
    }
    await recordRateLimitHybrid(rateCheck.entry);
    await recordRateLimitHybrid(userRateCheck.entry);
    console.info("[send-email] accepted by Resend", {
      to: maskEmailForLog(to),
      actorAgentId: agentAuth.agent.id,
      template: template || "legacy_html",
      id: data.id || null,
    });
    return json(res, 200, { ok: true, id: data.id || null }, req);
  } catch (err) {
    console.error("[send-email] network error", err?.message || err);
    return json(
      res,
      502,
      {
        error: "send_failed",
        message: "שגיאת רשת בשליחת המייל",
      },
      req
    );
  }
}
