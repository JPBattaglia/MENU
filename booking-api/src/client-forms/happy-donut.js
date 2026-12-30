// Contact form of My Happy Donut's site (myhappydonut.com, repo Donut), moved off Formspree on Dec 29, 2026.
//   POST /api/client-form/happy-donut   form fields: fname, email_address, service, message, website (spam trap)
// The message is kept privately in R2 and emailed to the shop, with Reply going to the customer. The shop's address is
// in worker_settings ('site-message-to:happy-donut'), not here, because this repository is public.
import { FROM_ADDRESS, escapeHtml } from "../lib/email.js";
import { r2Put } from "../lib/r2-retry.js";
import { readForm, shortHash } from "../memorial/message.js";

const ORIGINS = new Set(["https://myhappydonut.com", "https://www.myhappydonut.com"]);
const TOPICS = new Set(["General", "Large Order", "Catering", "Lotto", "Billing", "Other"]);
const PER_HOUR = 5;
const PER_DAY_ALL = 100;
const FROM = FROM_ADDRESS.replace(/^.*</, "My Happy Donut website <");

function emailHtml(m) {
  const row = (label, value) => `<tr><td style="padding:10px 14px;border-bottom:1px solid #8c3a72;font-size:13px;color:#ffc4e4;width:70px;vertical-align:top;">${label}</td><td style="padding:10px 14px;border-bottom:1px solid #8c3a72;font-size:15px;color:#ffffff;overflow-wrap:anywhere;">${escapeHtml(value || "Not given")}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark;}</style></head>
<body style="margin:0;padding:0;background-color:#1d0320;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#1d0320;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#35083a;border:1px solid #f45bb4;"><tr><td style="padding:28px;">
<p style="margin:0 0 6px;font-size:13px;color:#ffc4e4;">myhappydonut.com contact form</p>
<h1 style="margin:0 0 20px;font-size:24px;color:#ffffff;">New message: ${escapeHtml(m.topic)}</h1>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#27052b;">${row("Name", m.name)}${row("Email", m.email)}${row("About", m.topic)}</table>
<p style="margin:22px 0;font-size:16px;line-height:1.6;color:#ffffff;overflow-wrap:anywhere;">${escapeHtml(m.message).replace(/\r?\n/g, "<br>")}</p>
<p style="margin:0;font-size:13px;color:#ffc4e4;">${m.email ? "Hit Reply to answer the customer." : "The customer didn't leave an email address."}</p>
</td></tr></table></td></tr></table></body></html>`;
}

export async function handleHappyDonutForm(request, env, now = new Date()) {
  const origin = request.headers.get("Origin");
  if (!ORIGINS.has(origin)) return Response.json({ ok: false }, { status: 403 });
  const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store", Vary: "Origin", "Access-Control-Allow-Origin": origin } });
  const fail = (status, error) => reply(status, { ok: false, error });
  const sorry = "Your message couldn't be sent. Please try again in a few minutes, or call (415) 956-9189.";
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(403, { ok: false });
  if (!env.ASSETS || !env.DB || !env.RESEND_API_KEY) return fail(503, sorry);

  let form;
  try { form = await readForm(request, 64 * 1024); } catch { return fail(400, "Something went wrong. Please try again."); }
  const text = (key, limit) => { const v = form.get(key); return typeof v === "string" ? v.trim().slice(0, limit) : ""; };
  const line = (key, limit) => text(key, limit).replace(/[\x00-\x1f\x7f]+/g, " ");
  if (text("website", 200)) return reply(200, { ok: true }); // a robot filled the hidden box
  const topic = line("service", 40);
  const m = { name: line("fname", 120), email: line("email_address", 150), topic: TOPICS.has(topic) ? topic : "General", message: text("message", 8000) };
  if (!m.message) return fail(400, "Please write a message.");
  if (m.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(m.email)) return fail(400, "Please check your email address.");

  try {
    const to = (await env.DB.prepare("SELECT value FROM worker_settings WHERE key = 'site-message-to:happy-donut'").first())?.value;
    if (!to) throw new Error("no shop address set");
    const base = `private/client-forms/happy-donut/${now.toISOString().slice(0, 10)}/`;
    const mine = `${base}${now.toISOString().slice(11, 13)}-${await shortHash(`${env.RESEND_API_KEY}:${ip}`)}-`;
    const [own, all] = await Promise.all([env.ASSETS.list({ prefix: mine, limit: PER_HOUR }), env.ASSETS.list({ prefix: base, limit: PER_DAY_ALL })]);
    if (own.objects.length >= PER_HOUR || all.objects.length >= PER_DAY_ALL) return fail(429, "Too many messages right now. Please try again later, or call (415) 956-9189.");
    const id = crypto.randomUUID();
    await r2Put(env.ASSETS, `${mine}${id}.json`, JSON.stringify({ ...m, received: now.toISOString() }), { httpMetadata: { contentType: "application/json" } });
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `happy-donut/${id}` },
      body: JSON.stringify({
        from: FROM, to: [to], ...(m.email ? { reply_to: m.email } : {}),
        subject: `Website message (${m.topic})${m.name ? ` from ${m.name}` : ""}`,
        html: emailHtml(m),
        text: `Name: ${m.name || "Not given"}\nEmail: ${m.email || "Not given"}\nAbout: ${m.topic}\n\n${m.message}`
      })
    });
    if (!sent.ok) throw new Error(`email ${sent.status}`);
    return reply(201, { ok: true });
  } catch (error) {
    console.error("Happy Donut message failed", String(error?.message || error).slice(0, 80)); // never the message itself
    return fail(503, sorry);
  }
}
