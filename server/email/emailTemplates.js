/**
 * Server-side email templates for /api/send-email.
 * The client sends only `template` + data fields; subject, HTML and text are rendered here,
 * so a logged-in agent cannot send arbitrary content from the company domain.
 *
 * Templates mirror the client builders in src/lib/screenShareStore.js and
 * src/lib/remoteSupportStore.js (buildScreenShareEmail*, buildRustDeskEmail*).
 */

import { escapeHtml, isAllowedEmailLink } from "./emailSafety.js";

export const RUSTDESK_DOWNLOAD_URL = "https://rustdesk.com/download";

const MAX_NAME_CHARS = 80;
const MAX_URL_CHARS = 2048;

function cleanName(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_CHARS);
}

function cleanUrl(value) {
  const url = String(value ?? "").trim();
  if (!url || url.length > MAX_URL_CHARS) return "";
  return url;
}

function wrapHtml(innerRows) {
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;">
        <tr><td style="padding:24px 20px;color:#0f172a;font-size:15px;line-height:1.7;text-align:right;">
${innerRows}
          <p style="margin:0;color:#64748b;font-size:13px;">בברכה,<br>צוות התמיכה</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function renderScreenShare({ customerName, agentName, guestUrl }) {
  const subject = "שיתוף מסך לתמיכה טכנית (צפייה בלבד) — באישורך";
  const greetingText = customerName ? `שלום ${customerName},` : "שלום,";
  const agentText = agentName
    ? `נציג התמיכה (${agentName}) מבקש לצפות במסך המחשב שלך בדפדפן — לצורך טיפול בתקלה בלבד.`
    : "נציג התמיכה מבקש לצפות במסך המחשב שלך בדפדפן — לצורך טיפול בתקלה בלבד.";
  const text = `${greetingText}

${agentText}

**חשוב:** זו צפייה בלבד — אין שליטה בעכבר או במקלדת.

לחצו על הקישור, אשרו שיתוף מסך, ובחרו את החלון שברצונכם לשתף (מומלץ Chrome או Edge):

${guestUrl}

הוראות:
1. פתחו את הקישור בדפדפן
2. סמנו את תיבת האישור
3. לחצו «אני מאשר ומשתף מסך»
4. בחרו מסך / חלון / לשונית לשיתוף

בברכה,
צוות התמיכה`;

  const greeting = customerName ? `שלום ${escapeHtml(customerName)},` : "שלום,";
  const agentLine = agentName
    ? `נציג התמיכה (<strong>${escapeHtml(agentName)}</strong>) מבקש לצפות במסך המחשב שלך בדפדפן — לצורך טיפול בתקלה בלבד.`
    : "נציג התמיכה מבקש לצפות במסך המחשב שלך בדפדפן — לצורך טיפול בתקלה בלבד.";
  const url = escapeHtml(guestUrl);
  const html = wrapHtml(`          <p style="margin:0 0 16px;">${greeting}</p>
          <p style="margin:0 0 16px;">${agentLine}</p>
          <p style="margin:0 0 12px;padding:12px;background:#ecfdf5;border-radius:8px;color:#115e59;font-size:14px;">
            <strong>חשוב:</strong> זו צפייה בלבד — אין שליטה בעכבר או במקלדת.
          </p>
          <p style="margin:0 0 20px;text-align:center;">
            <a href="${url}" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;">פתיחת קישור שיתוף מסך</a>
          </p>
          <p style="margin:0 0 8px;font-size:13px;color:#64748b;">או העתיקו את הקישור:</p>
          <p style="margin:0 0 20px;word-break:break-all;font-size:13px;direction:ltr;text-align:left;"><a href="${url}" style="color:#0d9488;">${url}</a></p>
          <ol style="margin:0 0 20px;padding-right:20px;color:#334155;font-size:14px;">
            <li>פתחו את הקישור בדפדפן (מומלץ Chrome או Edge)</li>
            <li>סמנו את תיבת האישור</li>
            <li>לחצו «אני מאשר ומשתף מסך»</li>
            <li>בחרו מסך / חלון / לשונית לשיתוף</li>
          </ol>`);
  return { subject, html, text };
}

function renderRustDesk({ customerName, agentName, consentUrl }) {
  const subject = "קישור להורדת RustDesk — תמיכה מרחוק (באישורך בלבד)";
  const greetingText = customerName ? `שלום ${customerName},` : "שלום,";
  const agentText = agentName
    ? `נציג התמיכה (${agentName}) יבקש גישה מרחוק למחשבך — רק לאחר אישורך המפורש — לצורך טיפול בתקלה.`
    : "נציג התמיכה יבקש גישה מרחוק למחשבך — רק לאחר אישורך המפורש — לצורך טיפול בתקלה.";
  const consentText = consentUrl ? `\nלאישור מפורש לפני חיבור:\n${consentUrl}\n` : "";
  const text = `${greetingText}

${agentText}

להורדה והתקנה של RustDesk:
${RUSTDESK_DOWNLOAD_URL}
${consentText}
לאחר ההתקנה:
1. פתחו את RustDesk
2. שתפו את מזהה המכשיר (9 ספרות) עם הנציג
3. הגדירו סיסמה חד-פעמית לפי הוראת הנציג

בברכה,
צוות התמיכה`;

  const greeting = customerName ? `שלום ${escapeHtml(customerName)},` : "שלום,";
  const agentLine = agentName
    ? `נציג התמיכה (<strong>${escapeHtml(agentName)}</strong>) יבקש גישה מרחוק למחשבך — רק לאחר אישורך המפורש — לצורך טיפול בתקלה.`
    : "נציג התמיכה יבקש גישה מרחוק למחשבך — רק לאחר אישורך המפורש — לצורך טיפול בתקלה.";
  const consentBlock = consentUrl
    ? `<p style="margin:16px 0 0;">לאישור מפורש לפני חיבור:<br><a href="${escapeHtml(consentUrl)}" style="color:#4f46e5;word-break:break-all;">${escapeHtml(consentUrl)}</a></p>`
    : "";
  const html = wrapHtml(`          <p style="margin:0 0 16px;">${greeting}</p>
          <p style="margin:0 0 16px;">${agentLine}</p>
          <p style="margin:0 0 20px;text-align:center;">
            <a href="${escapeHtml(RUSTDESK_DOWNLOAD_URL)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;">הורדת RustDesk</a>
          </p>
          ${consentBlock}
          <ol style="margin:20px 0;padding-right:20px;color:#334155;font-size:14px;">
            <li>התקינו ופתחו את RustDesk</li>
            <li>שתפו את מזהה המכשיר (9 ספרות) עם הנציג</li>
            <li>הגדירו סיסמה חד-פעמית לפי הוראת הנציג</li>
          </ol>`);
  return { subject, html, text };
}

export const EMAIL_TEMPLATE_NAMES = ["screen_share", "rustdesk_download"];

/**
 * @param {string} template
 * @param {Record<string, unknown>} data — client data fields (customerName, guestUrl, consentUrl)
 * @param {{ agentName?: string, allowedLinkHosts: Set<string> }} ctx — agentName from the
 *   authenticated agent (never from the client)
 * @returns {{ ok: true, subject: string, html: string, text: string } | { ok: false, error: string, message: string }}
 */
export function renderEmailTemplate(template, data, ctx) {
  const d = data && typeof data === "object" ? data : {};
  const customerName = cleanName(d.customerName);
  const agentName = cleanName(ctx?.agentName);
  const hosts = ctx?.allowedLinkHosts || new Set();

  if (template === "screen_share") {
    const guestUrl = cleanUrl(d.guestUrl);
    if (!guestUrl || !isAllowedEmailLink(guestUrl, hosts)) {
      return { ok: false, error: "invalid_link", message: "קישור שיתוף המסך אינו מכתובת האפליקציה" };
    }
    return { ok: true, ...renderScreenShare({ customerName, agentName, guestUrl }) };
  }

  if (template === "rustdesk_download") {
    const consentUrl = cleanUrl(d.consentUrl);
    if (consentUrl && !isAllowedEmailLink(consentUrl, hosts)) {
      return { ok: false, error: "invalid_link", message: "קישור האישור אינו מכתובת האפליקציה" };
    }
    return { ok: true, ...renderRustDesk({ customerName, agentName, consentUrl }) };
  }

  return { ok: false, error: "unknown_template", message: "תבנית מייל לא מוכרת" };
}
