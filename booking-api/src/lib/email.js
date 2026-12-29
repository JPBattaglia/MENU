import { nowIso } from "./http.js";
import { noteMailResult } from "./alert-once.js";
import { withRunbook } from "./runbook.js";
import { signLinkToken } from "./links.js";

var RESEND_ENDPOINT = "https://api.resend.com/emails";

// Buyer address used by the sandbox self-test: Resend accepts it and delivers nowhere.
var SELF_TEST_EMAIL = "delivered@resend.dev";

var FROM_ADDRESS = "Menu-Made <orders@updates.menu-made.com>";

var REPLY_TO_ADDRESS = "info@menu-made.com";

var INTERNAL_BCC = "menu.automate@gmail.com";

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

async function logEmailEvent({
  eventType,
  projectId,
  orderId,
  customerId,
  payload
}, env) {
  await env.DB.prepare(`
      INSERT INTO business_events (
        id,
        created_at,
        event_type,
        entity_type,
        entity_id,
        actor_type,
        actor_id,
        correlation_id,
        payload_json
      )
      VALUES (
        ?,
        ?,
        ?,
        'PROJECT',
        ?,
        'SYSTEM',
        'MENU_MADE_EMAIL',
        ?,
        ?
      )
    `).bind(
    crypto.randomUUID(),
    nowIso(),
    eventType,
    projectId,
    orderId,
    JSON.stringify({
      customer_id: customerId,
      ...payload
    })
  ).run();
}

function looksLikeEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value.trim());
}

// Owner decision (Nov 9, 2026): emails use the website's dark blue #003344 (main.css --nav) with white text and cyan highlights (--cyan #00d6e6, --brand-soft #5ff2ff), not white.
const MAIL = { page: "#00222d", card: "#003344", bar: "#00222d", panel: "#004a5c", line: "#0a6f80", text: "#ffffff", soft: "#d9f3f6", cyan: "#00d6e6", link: "#5ff2ff", ink: "#012f34" };
const FOOTER_TD = `<tr><td style="padding:24px 32px;background-color:${MAIL.bar};">`;
// "light dark" (not "dark" alone): Apple Mail in light mode repaints a dark-only email with light backgrounds and dark
// text (owner saw it Nov 9, 2026). Declaring both tells clients the design already works in either mode, so they leave it.
const MAIL_HEAD = `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark;}a{color:${MAIL.link};}</style>`;

// Text that callers pass in was written for a white card (dark greys, a red warning, a green "done"). On the dark
// card those would vanish, so known colors get light equivalents and any other dark text becomes the soft white.
const DARK_TO_LIGHT = {
  "#9b1c1c": "#ff9c8f", "#a11": "#ff9c8f", "#aa1111": "#ff9c8f", "#b42318": "#ff9c8f", "#c0392b": "#ff9c8f",
  "#1a6b3a": "#7ee2a8", "#1b7a3a": "#7ee2a8", "#d2691e": "#ffc078",
  "#08747b": MAIL.link, "#00727c": MAIL.link, "#006d77": MAIL.link, "#00a7b5": MAIL.link
};
function luminance(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function onDark(html) {
  return String(html ?? "")
    .replace(/(^|[;"\s])(background-color|background|color)\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/g, (m, pre, prop, hex) => {
      const key = hex.toLowerCase();
      if (prop === "color") {
        if (DARK_TO_LIGHT[key]) return `${pre}${prop}:${DARK_TO_LIGHT[key]}`;
        return luminance(key) < 0.45 ? `${pre}${prop}:${MAIL.soft}` : m;
      }
      return luminance(key) > 0.6 ? `${pre}${prop}:${MAIL.panel}` : m;
    })
    .replace(/<a (?![^>]*\bstyle=)/g, `<a style="color:${MAIL.link};" `);
}

function brandedEmailHtml({ preheader, eyebrow, heading, paragraphs = [], buttons = [], rows = [], footnote = "" }) {
  const p = (html) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${MAIL.text};">${onDark(html)}</p>`;
  const button = (b) => b.primary
    ? `<tr><td style="padding:0 0 12px;"><a href="${escapeHtml(b.url)}" style="display:inline-block;background-color:${MAIL.cyan};color:${MAIL.ink};text-decoration:none;font-size:15px;font-weight:bold;padding:13px 22px;border-radius:6px;">${escapeHtml(b.label)}</a></td></tr>`
    : `<tr><td style="padding:0 0 12px;"><a href="${escapeHtml(b.url)}" style="display:inline-block;background-color:${MAIL.bar};color:${MAIL.text};text-decoration:none;font-size:15px;font-weight:bold;padding:12px 21px;border:1px solid ${MAIL.cyan};border-radius:6px;">${escapeHtml(b.label)}</a></td></tr>`;
  const row = (r) => `<tr><td style="padding:10px 14px;border-bottom:1px solid ${MAIL.line};font-size:12px;font-weight:bold;color:${MAIL.soft};width:120px;vertical-align:top;">${escapeHtml(r[0])}</td><td style="padding:10px 14px;border-bottom:1px solid ${MAIL.line};font-size:14px;color:${MAIL.text};overflow-wrap:anywhere;">${escapeHtml(r[1])}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${MAIL_HEAD}<title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background-color:${MAIL.page};font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;font-size:1px;color:${MAIL.page};max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${MAIL.page};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:${MAIL.card};border:1px solid ${MAIL.line};">
<tr><td style="background-color:${MAIL.bar};padding:28px 32px;border-bottom:4px solid ${MAIL.cyan};"><a href="https://menu-made.com" style="text-decoration:none;"><img src="https://menu-made.com/MENU1.png" width="220" alt="MENU-MADE" style="display:block;width:220px;max-width:100%;height:auto;border:0;"></a></td></tr>
<tr><td style="padding:32px;">
<p style="margin:0 0 12px;font-size:12px;font-weight:bold;letter-spacing:1px;color:${MAIL.link};">${escapeHtml(eyebrow)}</p>
<h1 style="margin:0 0 24px;font-size:26px;line-height:1.25;color:${MAIL.text};">${escapeHtml(heading)}</h1>
${paragraphs.map(p).join("\n")}
${rows.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${MAIL.panel};border:1px solid ${MAIL.line};margin:0 0 24px;">${rows.map(row).join("")}</table>` : ""}
${buttons.length ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0">${buttons.map(button).join("")}</table>` : ""}
${footnote ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:${MAIL.soft};">${onDark(footnote)}</p>` : ""}
</td></tr>
${FOOTER_TD}<p style="margin:0;font-size:14px;line-height:1.6;color:${MAIL.soft};"><a href="https://menu-made.com" style="color:${MAIL.link};">menu-made.com</a> &nbsp;·&nbsp; <a href="mailto:info@menu-made.com" style="color:${MAIL.link};">info@menu-made.com</a></p></td></tr>
</table></td></tr></table></body></html>`;
}

// Every email to a customer carries a "Your account" button (stage 9 part 2), so a buyer can always find their
// orders, deliveries and plan links again. Owner alerts, approval requests and the sign-in email itself don't.
const ACCOUNT_URL = "https://menu-made.com/account";
function isCustomerEmail(to, purpose, env) {
  const recipient = String(to || "").trim().toLowerCase();
  const owner = String(env?.OWNER_EMAIL || REPLY_TO_ADDRESS).trim().toLowerCase();
  if (!recipient || recipient === owner || recipient === String(REPLY_TO_ADDRESS).toLowerCase() || recipient === String(INTERNAL_BCC).toLowerCase()) return false;
  const kind = String(purpose || "");
  return !(kind === "AUTOMATION_ALERT" || kind === "ACCOUNT_SIGN_IN" || kind === "MENU_PREVIEW" || kind === "WEBSITE_PREVIEW" || kind === "SITE_FORM" || kind === "CALL_BOOKING" || kind.startsWith("OWNER") || kind.endsWith("_OWNER"));
}
function withAccountLink(html, text) {
  const block = `<tr><td style="padding:20px 32px;border-top:1px solid ${MAIL.line};"><p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:${MAIL.text};">Your orders, deliveries and plan links are always in your account. Sign in with this email address; no password needed.</p><a href="${ACCOUNT_URL}" style="display:inline-block;background-color:${MAIL.bar};color:${MAIL.text};text-decoration:none;font-size:14px;font-weight:bold;padding:9px 17px;border:1px solid ${MAIL.cyan};border-radius:6px;">Your account</a></td></tr>`;
  const marker = FOOTER_TD;
  const outHtml = typeof html !== "string" || html.includes(ACCOUNT_URL) ? html
    : html.includes(marker) ? html.replace(marker, block + marker)
    : html.includes("</body>") ? html.replace("</body>", `<p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;"><a href="${ACCOUNT_URL}">Your Menu-Made account</a>: orders, deliveries and plan links (sign in with this email).</p></body>`)
    : html + `<p><a href="${ACCOUNT_URL}">Your Menu-Made account</a></p>`;
  const outText = typeof text !== "string" || text.includes(ACCOUNT_URL) ? text
    : `${text}\n\nYour account (orders, deliveries and plan links; sign in with this email): ${ACCOUNT_URL}`;
  return { html: outHtml, text: outText };
}

// Stage 10 cross-sell: every Menu-made delivery email offers staff merch and Nino's design services (except the
// merch and Nino design deliveries themselves, which already do).
const MERCH_URL = "https://menu-made.com/staff-merch.html";
function withCrossSell(html, text) {
  const block = `<tr><td style="padding:16px 32px;border-top:1px solid ${MAIL.line};"><p style="margin:0;font-size:14px;line-height:1.6;color:${MAIL.text};">Shirts for your team in Nino Battaglia's designs, with your logo if you like: <a href="${MERCH_URL}" style="color:${MAIL.link};">staff merch</a>. Need a logo, flyer or printed menu? <a href="https://ninobattaglia.com/services.html#design-services" style="color:${MAIL.link};">Design by Nino</a>.</p></td></tr>`;
  const marker = FOOTER_TD;
  const outHtml = typeof html === "string" && !html.includes(MERCH_URL) && html.includes(marker) ? html.replace(marker, block + marker) : html;
  const outText = typeof text === "string" && !text.includes(MERCH_URL) ? `${text}\n\nStaff shirts in Nino Battaglia's designs: ${MERCH_URL}\nDesign by Nino (logos, flyers, menus): https://ninobattaglia.com/services.html` : text;
  return { html: outHtml, text: outText };
}

// Owner decision (Oct 30, 2026, stage 12 task 8): self-test emails (to delivered@resend.dev) count against Resend's
// free quota of 100 a day, and the daily self-tests sent about 55. Now only the first self-test email of each UTC day
// goes to Resend (proving the real send path daily); the rest are rendered, checked and logged as SENT with a
// "dry-" id, without calling Resend. Real customer and owner emails are never affected.
async function skipSelfTestSend(env, to, now = Date.now()) {
  if (to !== SELF_TEST_EMAIL || !env.DB) return false;
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    const r = await env.DB.prepare(`INSERT INTO worker_settings (key, value, updated_at) VALUES ('mail:selftest-real', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE worker_settings.value != excluded.value`)
      .bind(day, new Date(now).toISOString()).run();
    return !(Number(r?.meta?.changes || 0) > 0);
  } catch {
    return false;
  }
}

// Render check on every message (Stage 12, task 6): leftovers that mean a template was filled with missing data.
// Findings go on the communications row (metadata_json.lint); the daily EMAIL_HEALTH check reports them.
function lintEmail({ subject, html, text }) {
  const found = new Set();
  if (!String(subject || "").trim()) found.add("empty subject");
  const visible = [subject, text, String(html || "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ")].map((v) => String(v ?? "")).join("\n");
  if (/\bundefined\b/.test(visible)) found.add("undefined");
  if (/\bNaN\b/.test(visible)) found.add("NaN");
  if (/\[object Object\]/.test(visible)) found.add("[object Object]");
  if (/\$\{[^}]*\}/.test(visible)) found.add("unfilled ${...}");
  if (/\{\{[^}]*\}\}/.test(visible)) found.add("unfilled {{...}}");
  if (/(^|[\s:>])null([\s.,<]|$)/.test(visible)) found.add("null");
  return [...found];
}

async function sendTransactionalEmail(env, { to, subject, html, text, idempotencyKey, purpose, templateKey, context = {}, bccInternal = false, replyTo = "" }) {
  if (purpose === "ORDER_DELIVERY" && isCustomerEmail(to, purpose, env) && !/^delivery_(merch|nino_design)_/.test(String(templateKey || ""))) ({ html, text } = withCrossSell(html, text));
  if (isCustomerEmail(to, purpose, env)) ({ html, text } = withAccountLink(html, text));
  // Stage 13: every owner alert names its runbook entry and the one action to take (lib/runbook.js).
  if (purpose === "AUTOMATION_ALERT") {
    // Stage 13: every alert also carries a 7-day "Pause a service" link to the owner's on/off switches (lib/switches.js).
    const pauseUrl = env.PRODUCTION_RUNNER_SECRET
      ? await signLinkToken(env, { kind: "switches", id: "owner", ttlDays: 7 })
          .then((t) => `${String(env.PUBLIC_BASE_URL || "https://menu-made.com").replace(/\/+$/, "")}/api/switches?t=${encodeURIComponent(t)}`).catch(() => null)
      : null;
    ({ html, text } = withRunbook(html, text, templateKey, pauseUrl));
  }
  const lint = lintEmail({ subject, html, text });
  let ok = false;
  let providerId = null;
  let error = null;
  let recipientRejected = false; // Resend refused this one address (e.g. test@example.com), not email as a whole
  const dry = env.RESEND_API_KEY ? await skipSelfTestSend(env, to) : false;
  if (dry) {
    ok = true;
    providerId = `dry-${crypto.randomUUID()}`;
  } else if (!env.RESEND_API_KEY) {
    error = "RESEND_API_KEY is not configured";
  } else {
    try {
      const response = await fetch(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey
        },
        body: JSON.stringify({
          from: FROM_ADDRESS,
          to: [to],
          ...bccInternal && to !== SELF_TEST_EMAIL ? { bcc: [INTERNAL_BCC] } : {},
          reply_to: replyTo && looksLikeEmail(replyTo) ? replyTo : REPLY_TO_ADDRESS,
          subject,
          html,
          text
        })
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (response.ok) {
        ok = true;
        providerId = data?.id || null;
      } else {
        error = data?.message || data?.error || `Resend returned HTTP ${response.status}`;
        recipientRejected = (response.status === 422 || response.status === 400) && /`to`|recipient/i.test(String(data?.message || ""));
      }
    } catch (sendError) {
      error = sendError instanceof Error ? sendError.message : String(sendError);
    }
  }
  // Stage 12, task 7: a failed owner alert, or three failed sends in a row, reaches the owner through GitHub instead.
  // A bad recipient address is that one message's problem, not "email is down", so it doesn't count toward the alert.
  if (env.RESEND_API_KEY && !dry && !recipientRejected) await noteMailResult(env, { ok, toOwner: to === (env.OWNER_EMAIL || REPLY_TO_ADDRESS), error }).catch(() => null);
  try {
    const timestamp = nowIso();
    await env.DB.prepare(`
        INSERT INTO communications (
          id, created_at, customer_id, business_id, order_id, project_id,
          channel, direction, purpose, template_key, subject, recipient,
          status, provider_message_id, sent_at, error_message, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, 'EMAIL', 'OUTBOUND', ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
      crypto.randomUUID(),
      timestamp,
      context.customerId || null,
      context.businessId || null,
      context.orderId || null,
      context.projectId || null,
      purpose,
      templateKey,
      subject,
      to,
      ok ? "SENT" : "FAILED",
      providerId,
      ok ? timestamp : null,
      ok ? null : String(error).slice(0, 500),
      JSON.stringify({ idempotency_key: idempotencyKey, ...lint.length ? { lint } : {}, ...dry ? { dry: true } : {} })
    ).run();
  } catch (logError) {
    console.error("Communication log failed:", logError instanceof Error ? logError.message : String(logError));
  }
  return { ok, id: providerId, error };
}

export {
  lintEmail,
  skipSelfTestSend,
  isCustomerEmail,
  withAccountLink,
  SELF_TEST_EMAIL,
  RESEND_ENDPOINT,
  FROM_ADDRESS,
  REPLY_TO_ADDRESS,
  INTERNAL_BCC,
  escapeHtml,
  logEmailEvent,
  looksLikeEmail,
  brandedEmailHtml,
  FOOTER_TD,
  MAIL,
  onDark,
  sendTransactionalEmail
};
