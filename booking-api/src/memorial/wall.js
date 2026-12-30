// Memory wall of the owner's memorial site for his father (battagliatony.com/memories.html), added Dec 30, 2026.
//   POST /api/memorial/memory            a visitor's memory: name, relation, email, message, photo, website (spam trap)
//   GET  /api/memorial/memory/<id>?t=    owner's link from the email: shows the memory with Approve and Remove buttons
//   POST /api/memorial/memory/<id>?t=    the button pressed (opening the link alone changes nothing: mail apps open links)
//   GET  /api/memorial/memories          approved memories only, without emails
//   GET  /api/memorial/photo/<id>        photo of an approved memory (or, with the owner's t, of one waiting)
// Nothing appears on the site until the owner approves it. Kept in R2: private/memorial-wall/item/<id>.json and
// photo/<id>, plus wall.json, the approved list, so a page view reads one small file.
import { FROM_ADDRESS, REPLY_TO_ADDRESS, escapeHtml } from "../lib/email.js";
import { signLinkToken, verifyLinkToken } from "../lib/links.js";
import { r2Get, r2Put } from "../lib/r2-retry.js";
import { ORIGINS, base64, readForm, reply, shortHash } from "./message.js";

const ROOT = "private/memorial-wall/";
const KIND = "memorial-memory";
const PHOTO_MAX = 6 * 1024 * 1024;
const PER_HOUR = 4;
const PER_DAY_ALL = 60;
const FROM = FROM_ADDRESS.replace(/^.*</, "Tony Battaglia Memorial <");
const PAGE = "https://battagliatony.com/memories.html";

function photoType(b) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) return "image/png";
  return null;
}
const shell = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><style>:root{color-scheme:light dark;supported-color-schemes:light dark;}</style><title>Tony Battaglia Memorial</title></head>
<body style="margin:0;padding:0;background-color:#020c24;font-family:Georgia,serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#020c24;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#041c59;border:1px solid #e1b661;"><tr><td style="padding:28px;">${body}</td></tr></table></td></tr></table></body></html>`;
const h1 = (text) => `<h1 style="margin:0 0 20px;font-size:25px;color:#f1dfae;">${escapeHtml(text)}</h1>`;
const p = (html) => `<p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#ffffff;overflow-wrap:anywhere;">${html}</p>`;
const words = (m) => `${p(`<strong style="color:#f1dfae;">${escapeHtml(m.name)}</strong>${m.relation ? `<br>${escapeHtml(m.relation)}` : ""}${m.email ? `<br>${escapeHtml(m.email)} (never shown on the site)` : ""}`)}${p(escapeHtml(m.message).replace(/\r?\n/g, "<br>"))}`;
const BUTTON = "display:inline-block;padding:14px 26px;margin:0 10px 10px 0;border:1px solid #e1b661;border-radius:999px;font:17px Georgia,serif;text-decoration:none;cursor:pointer;";
const html = (status, body) => new Response(shell(body), { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" } });

async function readJson(env, key) {
  const object = await r2Get(env.ASSETS, key);
  return object ? JSON.parse(await object.text()) : null;
}
const writeJson = (env, key, value) => r2Put(env.ASSETS, key, JSON.stringify(value), { httpMetadata: { contentType: "application/json" } });

export async function handleMemorySubmit(request, env, now = new Date()) {
  const origin = request.headers.get("Origin");
  if (!ORIGINS.has(origin)) return reply(origin, 403, { ok: false });
  const fail = (status, error) => reply(origin, status, { ok: false, error });
  const sorry = "Your memory couldn't be sent. Please try again in a few minutes.";
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return reply(origin, 403, { ok: false });
  if (!env.ASSETS || !env.RESEND_API_KEY || !env.PRODUCTION_RUNNER_SECRET) return fail(503, sorry);
  let form;
  try { form = await readForm(request, PHOTO_MAX + 64 * 1024); } catch (error) { return /large/.test(error.message) ? fail(413, "That photo is too big. Please try a smaller one.") : fail(400, "Something went wrong. Please try again."); }
  const text = (key, limit) => { const v = form.get(key); return typeof v === "string" ? v.trim().slice(0, limit) : ""; };
  const line = (key, limit) => text(key, limit).replace(/[\x00-\x1f\x7f]+/g, " ");
  if (text("website", 200)) return reply(origin, 200, { ok: true }); // a robot filled the hidden box
  const m = { name: line("name", 80), relation: line("relation", 80), email: line("email", 150), message: text("message", 4000) };
  if (!m.name) return fail(400, "Please add your name.");
  if (!m.message) return fail(400, "Please write your memory.");
  if (m.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(m.email)) return fail(400, "Please check your email address.");
  const file = form.get("photo");
  let photo = null;
  if (file && typeof file !== "string" && file.size) {
    if (file.size > PHOTO_MAX) return fail(413, "That photo is too big. Please try a smaller one.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = photoType(bytes);
    if (!type) return fail(400, "Please choose a JPG or PNG photo.");
    photo = { bytes, type };
  }
  try {
    const day = now.toISOString().slice(0, 10);
    const mine = `${ROOT}count/${day}/${now.toISOString().slice(11, 13)}-${await shortHash(`${env.RESEND_API_KEY}:${ip}`)}-`;
    const [own, all] = await Promise.all([env.ASSETS.list({ prefix: mine, limit: PER_HOUR }), env.ASSETS.list({ prefix: `${ROOT}count/${day}/`, limit: PER_DAY_ALL })]);
    if (own.objects.length >= PER_HOUR || all.objects.length >= PER_DAY_ALL) return fail(429, "Too many messages right now. Please try again in an hour.");
    const id = crypto.randomUUID();
    await r2Put(env.ASSETS, `${mine}${id}`, "1");
    if (photo) await r2Put(env.ASSETS, `${ROOT}photo/${id}`, photo.bytes, { httpMetadata: { contentType: photo.type } });
    await writeJson(env, `${ROOT}item/${id}.json`, { id, ...m, photo: Boolean(photo), received: now.toISOString(), status: "waiting" });
    // Long-lived on purpose: the same link takes a memory down later.
    const link = `https://menu-made.com/api/memorial/memory/${id}?t=${await signLinkToken(env, { kind: KIND, id, ttlDays: 3650 })}`;
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `memory/${id}` },
      body: JSON.stringify({
        from: FROM, to: [env.OWNER_EMAIL || REPLY_TO_ADDRESS], ...(m.email ? { reply_to: m.email } : {}),
        subject: `Approve a memory of Dad from ${m.name}?`,
        html: shell(`${h1("A new memory of your dad")}${words(m)}${photo ? p("Their photo is attached.") : ""}<a href="${link}" style="${BUTTON}background-color:#0b3dba;color:#f1dfae;">Review this memory</a>${p("")}<p style="margin:0;font-size:13px;line-height:1.6;color:#f1dfae;">It isn't on the site yet. The button opens a page where you can approve it or turn it down. Keep this email: the same button takes a memory down later.</p>`),
        text: `${m.name}${m.relation ? ` (${m.relation})` : ""} shared a memory:\n\n${m.message}\n\nIt isn't on the site yet. Approve it or turn it down here:\n${link}`,
        ...(photo ? { attachments: [{ filename: photo.type === "image/png" ? "photo.png" : "photo.jpg", content: base64(photo.bytes), content_type: photo.type }] } : {})
      })
    });
    if (!sent.ok) throw new Error(`email ${sent.status}`);
    return reply(origin, 201, { ok: true });
  } catch (error) {
    console.error("Memorial memory failed", String(error?.message || error).slice(0, 80)); // never the memory itself
    return fail(503, sorry);
  }
}

export async function handleMemoryReview(request, env, id) {
  const token = new URL(request.url).searchParams.get("t") || "";
  const link = await verifyLinkToken(env, token, [KIND], id);
  if (!link || link.expired) return html(403, `${h1("This link doesn't work")}${p("Please open the newest email about this memory and try its button again.")}`);
  const item = await readJson(env, `${ROOT}item/${id}.json`);
  if (!item) return html(404, `${h1("This memory is gone")}${p("It may already have been deleted.")}`);
  if (request.method === "POST") {
    const choice = String((await request.formData().catch(() => new FormData())).get("choice") || "");
    if (choice !== "approve" && choice !== "remove") return html(400, `${h1("Something went wrong")}${p("Please go back and press a button again.")}`);
    const wall = ((await readJson(env, `${ROOT}wall.json`)) || []).filter((m) => m.id !== id);
    if (choice === "approve") wall.push({ id, name: item.name, relation: item.relation, message: item.message, photo: item.photo, received: item.received });
    wall.sort((a, b) => b.received.localeCompare(a.received));
    await writeJson(env, `${ROOT}wall.json`, wall);
    item.status = choice === "approve" ? "approved" : "removed";
    await writeJson(env, `${ROOT}item/${id}.json`, item);
    return html(200, choice === "approve"
      ? `${h1("It's on the site")}${p(`${escapeHtml(item.name)}'s memory now appears on the Memories page.`)}<a href="${PAGE}" style="${BUTTON}background-color:#0b3dba;color:#f1dfae;">See the Memories page</a>`
      : `${h1("Not on the site")}${p(`${escapeHtml(item.name)}'s memory won't appear on the Memories page. You can change your mind with the same email button.`)}`);
  }
  const live = item.status === "approved";
  const button = (value, label, style) => `<button type="submit" name="choice" value="${value}" style="${BUTTON}${style}">${label}</button>`;
  return html(200, `${h1(live ? "This memory is on the site" : "Approve this memory?")}${words(item)}${item.photo ? `<img src="/api/memorial/photo/${id}?t=${encodeURIComponent(token)}" alt="Photo sent with this memory" style="display:block;max-width:100%;height:auto;margin:0 0 20px;">` : ""}
<form method="POST" style="margin:0;">${live ? "" : button("approve", "Approve and show it", "background-color:#0b3dba;color:#f1dfae;")}${button("remove", live ? "Take it down" : "Don't show it", "background-color:#031540;color:#ffffff;")}</form>`);
}

export async function handleMemoryList(request, env) {
  const wall = await readJson(env, `${ROOT}wall.json`).catch(() => null);
  const res = reply(request.headers.get("Origin"), 200, { memories: (wall || []).map(({ id, name, relation, message, photo }) => ({ id, name, relation, message, photo: Boolean(photo) })) });
  res.headers.set("Cache-Control", "public, max-age=60");
  return res;
}

export async function handleMemoryPhoto(request, env, id) {
  const token = new URL(request.url).searchParams.get("t");
  const owner = token ? await verifyLinkToken(env, token, [KIND], id) : null;
  if (!owner || owner.expired) {
    const wall = (await readJson(env, `${ROOT}wall.json`)) || [];
    if (!wall.some((m) => m.id === id && m.photo)) return new Response("Not found", { status: 404 });
  }
  const object = await r2Get(env.ASSETS, `${ROOT}photo/${id}`);
  if (!object) return new Response("Not found", { status: 404 });
  const type = object.httpMetadata?.contentType === "image/png" ? "image/png" : "image/jpeg";
  return new Response(await object.arrayBuffer(), { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": token ? "no-store" : "public, max-age=3600" } });
}
