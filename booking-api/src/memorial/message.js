// Contact form of the owner's memorial site for his father (battagliatony.com, repo Padre), added Dec 29, 2026 so its
// photo and document uploads need no paid form service. The site is static (GitHub Pages), so the form posts here.
//   POST /api/memorial/message   multipart: firstName, lastName, email, subject, message, website (spam trap), files[]
// The message and files are kept privately in R2 (private/memorial/...), then emailed to the owner with the files
// attached. Nothing is sent to the visitor, so the form can't be used to send mail to strangers.
import { FROM_ADDRESS, REPLY_TO_ADDRESS, escapeHtml } from "../lib/email.js";
import { r2Put } from "../lib/r2-retry.js";

export const ORIGINS = new Set(["https://battagliatony.com", "https://www.battagliatony.com"]);
const MB = 1024 * 1024;
export const MAX_FILES = 5;
// Resend and most mailboxes refuse mail over about 20-25 MB once attachments are encoded (a third larger).
export const MAX_TOTAL = 14 * MB;
const PER_HOUR = 5;
const PER_DAY_ALL = 60;
export const FROM = FROM_ADDRESS.replace(/^.*</, "Tony Battaglia Memorial <");

const at = (bytes, offset, text) => [...text].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
const starts = (bytes, values) => values.every((v, i) => bytes[i] === v);
const jpeg = { mime: "image/jpeg", ok: (b) => starts(b, [255, 216, 255]) };
const heic = { mime: "image/heic", ok: (b) => at(b, 4, "ftyp") };
const TYPES = {
  jpg: jpeg, jpeg, heic, heif: heic,
  png: { mime: "image/png", ok: (b) => starts(b, [137, 80, 78, 71]) },
  gif: { mime: "image/gif", ok: (b) => at(b, 0, "GIF8") },
  webp: { mime: "image/webp", ok: (b) => at(b, 0, "RIFF") && at(b, 8, "WEBP") },
  pdf: { mime: "application/pdf", ok: (b) => at(b, 0, "%PDF-") },
  doc: { mime: "application/msword", ok: (b) => starts(b, [208, 207, 17, 224]) },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ok: (b) => starts(b, [80, 75, 3, 4]) },
  txt: { mime: "text/plain", ok: (b) => !b.includes(0) }
};

export function reply(origin, status, body) {
  const headers = { "Cache-Control": "no-store", Vary: "Origin" };
  if (ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return Response.json(body, { status, headers });
}

export async function readForm(request, max) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty");
  const chunks = []; let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error("too large"); }
    chunks.push(value);
  }
  return new Response(new Blob(chunks), { headers: { "Content-Type": request.headers.get("Content-Type") } }).formData();
}

export function base64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export async function shortHash(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].slice(0, 10).map((n) => n.toString(16).padStart(2, "0")).join("");
}

function emailHtml(m) {
  const row = (label, value) => value ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #8a7440;font-size:13px;color:#f1dfae;width:80px;vertical-align:top;">${label}</td><td style="padding:10px 14px;border-bottom:1px solid #8a7440;font-size:15px;color:#ffffff;overflow-wrap:anywhere;">${escapeHtml(value)}</td></tr>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark;}</style></head>
<body style="margin:0;padding:0;background-color:#020c24;font-family:Georgia,serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#020c24;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#041c59;border:1px solid #e1b661;"><tr><td style="padding:28px;">
<p style="margin:0 0 6px;font-size:13px;color:#e1b661;">battagliatony.com</p>
<h1 style="margin:0 0 20px;font-size:25px;color:#f1dfae;">A message for your family</h1>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#031540;">${row("From", m.name)}${row("Email", m.email)}${row("Subject", m.subject)}${row("Files", m.files.map((f) => f.name).join(", "))}</table>
<p style="margin:22px 0;font-size:16px;line-height:1.65;color:#ffffff;overflow-wrap:anywhere;">${escapeHtml(m.message || "(No message, files only)").replace(/\r?\n/g, "<br>")}</p>
<p style="margin:0;font-size:13px;color:#f1dfae;">${m.email ? "Reply to this email to write back to them." : "They didn't leave an email address."}</p>
</td></tr></table></td></tr></table></body></html>`;
}

export async function handleMemorialMessage(request, env, now = new Date()) {
  const origin = request.headers.get("Origin");
  if (!ORIGINS.has(origin)) return reply(origin, 403, { ok: false });
  const fail = (status, error) => reply(origin, status, { ok: false, error });
  if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("multipart/form-data")) return fail(415, "Please use the form on the site.");
  if (!env.ASSETS || !env.RESEND_API_KEY) return fail(503, "Messages can't be sent right now. Please try again later.");
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(origin, 403, { ok: false });

  let form;
  try { form = await readForm(request, MAX_TOTAL + 64 * 1024); } catch (error) {
    return /large/.test(error.message) ? fail(413, "Those files are too big together. Please keep them under 14 MB.") : fail(400, "Something went wrong. Please try again.");
  }
  const text = (key, limit) => { const v = form.get(key); return typeof v === "string" ? v.trim().slice(0, limit) : ""; };
  const line = (key, limit) => text(key, limit).replace(/[\x00-\x1f\x7f]+/g, " ");
  if (text("website", 200)) return reply(origin, 200, { ok: true }); // a robot filled the hidden box
  const m = { name: `${line("firstName", 80)} ${line("lastName", 80)}`.trim(), email: line("email", 150), subject: line("subject", 150), message: text("message", 10000), files: [] };
  if (m.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(m.email)) return fail(400, "Please check your email address.");

  const uploads = form.getAll("files").filter((f) => typeof f !== "string" && f.size);
  if (uploads.length > MAX_FILES) return fail(400, `Please send up to ${MAX_FILES} files at a time.`);
  if (uploads.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL) return fail(413, "Those files are too big together. Please keep them under 14 MB.");
  for (const file of uploads) {
    const name = String(file.name).split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g, "").slice(-120) || "file";
    const type = TYPES[name.split(".").pop().toLowerCase()];
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!type || !type.ok(bytes)) return fail(400, `"${name}" can't be sent. Please use photos, PDF, Word or text files.`);
    m.files.push({ name, mime: type.mime, bytes });
  }
  if (!m.message && !m.files.length) return fail(400, "Please write a message or add a file.");

  try {
    const day = now.toISOString().slice(0, 10);
    const base = `private/memorial/${day}/`;
    const mine = `${base}${now.toISOString().slice(11, 13)}-${await shortHash(`${env.RESEND_API_KEY}:${ip}`)}/`;
    // One folder per message; the delimiter makes each folder count once however many files it holds.
    const [own, all] = await Promise.all([env.ASSETS.list({ prefix: mine, delimiter: "/" }), env.ASSETS.list({ prefix: `${base}count/`, limit: PER_DAY_ALL })]);
    if ((own.delimitedPrefixes || []).length >= PER_HOUR || all.objects.length >= PER_DAY_ALL) return fail(429, "Too many messages right now. Please try again in an hour.");
    const id = crypto.randomUUID();
    await r2Put(env.ASSETS, `${base}count/${id}`, "1");
    const { files, ...fields } = m;
    await r2Put(env.ASSETS, `${mine}${id}/message.json`, JSON.stringify({ ...fields, files: files.map((f) => f.name), received: now.toISOString() }), { httpMetadata: { contentType: "application/json" } });
    for (const [i, f] of files.entries()) await r2Put(env.ASSETS, `${mine}${id}/${i + 1}`, f.bytes, { httpMetadata: { contentType: f.mime }, customMetadata: { filename: encodeURIComponent(f.name) } });

    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `memorial/${id}` },
      body: JSON.stringify({
        from: FROM, to: [env.OWNER_EMAIL || REPLY_TO_ADDRESS], ...(m.email ? { reply_to: m.email } : {}),
        subject: `Dad's memorial site: ${m.subject || `message from ${m.name || "a visitor"}`}`,
        html: emailHtml(m),
        text: `From: ${m.name || "Not given"}\nEmail: ${m.email || "Not given"}\nSubject: ${m.subject}\nFiles: ${files.map((f) => f.name).join(", ") || "None"}\n\n${m.message}`,
        ...(files.length ? { attachments: files.map((f) => ({ filename: f.name, content: base64(f.bytes), content_type: f.mime })) } : {})
      })
    });
    if (!sent.ok) throw new Error(`email ${sent.status}`);
    return reply(origin, 201, { ok: true });
  } catch (error) {
    console.error("Memorial message failed", String(error?.message || error).slice(0, 80)); // never the message itself
    return fail(503, "Your message couldn't be sent. Please try again in a few minutes.");
  }
}
