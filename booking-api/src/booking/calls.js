// The 15-minute call calendar on the Contact page (owner, Dec 24, 2026, from his SBDC advisor's suggestions).
// A visitor picks an open time; it is held for them and the owner gets an email with one button. Nothing is promised
// until he presses Confirm, because his calendar isn't connected to the site.
//   GET  /api/calls/times                 open times, weekdays, Pacific
//   POST /api/calls                       ask for one
//   GET|POST /api/calls/<id>?t=<token>    the owner's confirm / decline page (GET never changes anything: link scanners)
//   GET  /api/calls/<id>/invite.ics?t=    the calendar event, for him or for the caller
import { ownerEmailAddress, publicBaseUrl } from "../lib/config.js";
import { brandedEmailHtml, escapeHtml, looksLikeEmail, sendTransactionalEmail } from "../lib/email.js";
import { simplePage } from "../lib/http.js";
import { signLinkToken, verifyLinkToken } from "../lib/links.js";

const ZONE = "America/Los_Angeles";
const MINUTES = 15;
const DAYS_SHOWN = 15;
// The hours the booking form has always offered (booking.js TIMES), Pacific, 24-hour.
const HOURS = [9, 10, 11, 13, 14, 15];
const CLOSED = new Set(["01-01", "07-04", "12-24", "12-25", "12-31"]);
const PER_NETWORK_PER_DAY = 3;
const PER_DAY = 30;
const OWNER_KIND = "call-owner";
const INVITE_KIND = "call-invite";
const ORIGINS = new Set(["https://menu-made.com", "https://www.menu-made.com"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// The UTC instant of a wall-clock hour in San Francisco, right on both sides of a clock change.
function pacificInstant(day, hour) {
  const guess = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(guess).map((p) => [p.type, p.value]));
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
  return new Date(guess + (guess - shown)).toISOString();
}

const pacificDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
const timeLabel = (iso) => new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" }).format(Date.parse(iso));
const whenLabel = (iso) => `${new Intl.DateTimeFormat("en-US", { timeZone: ZONE, weekday: "long", month: "long", day: "numeric" }).format(Date.parse(iso))}, ${timeLabel(iso)} Pacific`;

// Every time on offer, from the next day on, before taking out the ones already asked for.
function allTimes(now = Date.now()) {
  const days = [];
  let noon = Date.parse(`${pacificDay(now)}T12:00:00Z`);
  while (days.length < DAYS_SHOWN) {
    noon += 864e5;
    const date = new Date(noon);
    const day = date.toISOString().slice(0, 10);
    if ([0, 6].includes(date.getUTCDay()) || CLOSED.has(day.slice(5))) continue;
    days.push({ day, times: HOURS.map((h) => pacificInstant(day, h)) });
  }
  return days;
}

async function openTimes(env, now = Date.now()) {
  const days = allTimes(now);
  const rows = (await env.DB.prepare("SELECT start_at FROM mm_calls WHERE status IN ('REQUESTED','CONFIRMED') AND start_at >= ?").bind(days[0].times[0]).all()).results || [];
  const taken = new Set(rows.map((r) => r.start_at));
  return days.map((d) => ({ day: d.day, times: d.times.filter((t) => !taken.has(t)).map((t) => ({ start: t, label: timeLabel(t) })) }));
}

async function handleCallTimes(_request, env) {
  try {
    return json({ ok: true, zone: ZONE, minutes: MINUTES, days: await openTimes(env) });
  } catch (error) {
    console.error("Call times failed:", error instanceof Error ? error.message : String(error));
    return json({ ok: false }, 503);
  }
}

function clean(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.website) return null;
  const out = {};
  for (const [key, limit] of Object.entries({ id: 36, start: 30, name: 100, business: 150, email: 150, phone: 40, notes: 600 })) {
    const value = raw[key] ?? "";
    if (typeof value !== "string" || value.length > limit) return null;
    out[key] = value.trim();
    if (key !== "notes" && /[\r\n\x00]/.test(out[key])) return null;
  }
  out.id = out.id.toLowerCase();
  if (!UUID.test(out.id) || !out.name || !looksLikeEmail(out.email)) return null;
  if (out.phone.replace(/\D/g, "").length < 10) return null;
  return out;
}

async function networkHash(env, request) {
  const salt = env.BOOKING_RATE_SALT || env.PRODUCTION_RUNNER_SECRET || env.RESEND_API_KEY || "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:call:${request.headers.get("CF-Connecting-IP") || ""}`));
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

const byId = (env, id) => env.DB.prepare("SELECT * FROM mm_calls WHERE id = ?").bind(id).first();

async function callUrl(env, id, kind, path = "") {
  const token = await signLinkToken(env, { kind, id, ttlDays: 45 });
  return `${publicBaseUrl(env)}/api/calls/${id}${path}?t=${encodeURIComponent(token)}`;
}

async function handleCallRequest(request, env, ctx) {
  if (!ORIGINS.has(request.headers.get("Origin"))) return json({ ok: false }, 403);
  const text = await request.text().catch(() => "");
  if (text.length > 8192) return json({ ok: false }, 413);
  let raw = null;
  try { raw = JSON.parse(text); } catch { raw = null; }
  const data = clean(raw);
  if (!data) return json({ ok: false, reason: "details" }, 400);
  const before = await byId(env, data.id);
  if (before) {
    const same = before.start_at === data.start && before.email === data.email;
    return same ? json({ ok: true, when: whenLabel(before.start_at) }) : json({ ok: false }, 409);
  }
  if (!allTimes().some((d) => d.times.includes(data.start))) return json({ ok: false, reason: "taken" }, 409);
  const now = new Date();
  const since = new Date(now.getTime() - 864e5).toISOString();
  const network = await networkHash(env, request);
  // The limits and the insert are one statement, and the unique index on open calls stops two people holding one time.
  const result = await env.DB.prepare(`INSERT INTO mm_calls (id, start_at, status, name, business, email, phone, notes, ip_hash, created_at)
      SELECT ?, ?, 'REQUESTED', ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM mm_calls WHERE ip_hash = ? AND created_at > ?) < ?
        AND (SELECT COUNT(*) FROM mm_calls WHERE created_at > ?) < ?
      ON CONFLICT DO NOTHING`)
    .bind(data.id, data.start, data.name, data.business, data.email, data.phone, data.notes, network, now.toISOString(), network, since, PER_NETWORK_PER_DAY, since, PER_DAY).run();
  if (!result.meta.changes) {
    const taken = await env.DB.prepare("SELECT id FROM mm_calls WHERE start_at = ? AND status IN ('REQUESTED','CONFIRMED')").bind(data.start).first();
    return taken ? json({ ok: false, reason: "taken" }, 409) : json({ ok: false, reason: "limit" }, 429);
  }
  const mail = emailRequest(env, { ...data, start_at: data.start }).catch((error) => console.error("Call emails failed:", error instanceof Error ? error.message : String(error)));
  if (ctx?.waitUntil) ctx.waitUntil(mail); else await mail;
  return json({ ok: true, when: whenLabel(data.start) }, 201);
}

const rowsFor = (call) => [["When", whenLabel(call.start_at)], ["Name", call.name], ...(call.business ? [["Business", call.business]] : []), ["Phone", call.phone], ["Email", call.email], ...(call.notes ? [["About", call.notes]] : [])];
const asText = (rows) => rows.map((r) => `${r[0]}: ${r[1]}`).join("\n");

async function emailRequest(env, call) {
  const when = whenLabel(call.start_at);
  const link = await callUrl(env, call.id, OWNER_KIND);
  await sendTransactionalEmail(env, {
    to: ownerEmailAddress(env), replyTo: call.email, subject: `Call request: ${call.business || call.name}, ${when}`,
    html: brandedEmailHtml({ preheader: `Confirm or decline ${when}.`, eyebrow: "CALL REQUEST", heading: "Someone wants a 15-minute call",
      paragraphs: ["The time is held for them. They have been told it isn't set until you confirm."], rows: rowsFor(call),
      buttons: [{ label: "Confirm or decline", url: link, primary: true }] }),
    text: `Someone wants a 15-minute call.\n\n${asText(rowsFor(call))}\n\nConfirm or decline: ${link}`,
    idempotencyKey: `call/${call.id}/owner`, purpose: "OWNER_CALL_REQUEST", templateKey: "call_request_owner_v1"
  });
  await sendTransactionalEmail(env, {
    to: call.email, subject: "We have your call request",
    html: brandedEmailHtml({ preheader: `You asked for ${when}.`, eyebrow: "CALL REQUEST", heading: "We have your call request",
      paragraphs: [`Hi ${escapeHtml(call.name)},`, `You asked for <strong>${escapeHtml(when)}</strong>. We're holding that time and will email you once it's confirmed.`, "Need a different time? Reply to this email."] }),
    text: `Hi ${call.name},\n\nYou asked for ${when}. We're holding that time and will email you once it's confirmed.\n\nNeed a different time? Reply to this email.`,
    idempotencyKey: `call/${call.id}/received`, purpose: "CALL_BOOKING", templateKey: "call_received_v1"
  });
}

async function emailAnswer(env, call, confirmed) {
  const when = whenLabel(call.start_at);
  const invite = confirmed ? await callUrl(env, call.id, INVITE_KIND, "/invite.ics") : "";
  const again = `${publicBaseUrl(env)}/contact.html#book-call`;
  return sendTransactionalEmail(env, confirmed ? {
    to: call.email, subject: `Confirmed: your call on ${when}`,
    html: brandedEmailHtml({ preheader: `We'll call you ${when}.`, eyebrow: "CALL CONFIRMED", heading: "Your call is confirmed",
      paragraphs: [`Hi ${escapeHtml(call.name)},`, `JP from Menu-made will call you at ${escapeHtml(call.phone)} on <strong>${escapeHtml(when)}</strong>. It takes about 15 minutes.`, "Something came up? Reply to this email."],
      buttons: [{ label: "Add to my calendar", url: invite, primary: true }] }),
    text: `Hi ${call.name},\n\nJP from Menu-made will call you at ${call.phone} on ${when}. It takes about 15 minutes.\n\nAdd to your calendar: ${invite}\n\nSomething came up? Reply to this email.`,
    idempotencyKey: `call/${call.id}/confirmed`, purpose: "CALL_BOOKING", templateKey: "call_confirmed_v1"
  } : {
    to: call.email, subject: "Can we find another time for your call?",
    html: brandedEmailHtml({ preheader: "That time doesn't work after all.", eyebrow: "CALL REQUEST", heading: "Can we find another time?",
      paragraphs: [`Hi ${escapeHtml(call.name)},`, `Sorry, ${escapeHtml(when)} doesn't work on our side. Please pick another time, or reply with one that suits you.`],
      buttons: [{ label: "Pick another time", url: again, primary: true }] }),
    text: `Hi ${call.name},\n\nSorry, ${when} doesn't work on our side. Please pick another time, or reply with one that suits you.\n\n${again}`,
    idempotencyKey: `call/${call.id}/declined`, purpose: "CALL_BOOKING", templateKey: "call_declined_v1"
  });
}

const details = (call) => `<dl>${rowsFor(call).map((r) => `<dt>${escapeHtml(r[0])}</dt><dd>${escapeHtml(r[1])}</dd>`).join("")}</dl>`;

async function answeredPage(env, call, note = "") {
  if (call.status === "CONFIRMED") {
    const ics = await callUrl(env, call.id, OWNER_KIND, "/invite.ics");
    return simplePage(200, "Call confirmed", `<p>You're calling ${escapeHtml(call.name)} at ${escapeHtml(call.phone)}.${note}</p>${details(call)}<p><a class="btn" href="${escapeHtml(ics)}">Add to my calendar</a></p>`);
  }
  return simplePage(200, "Call declined", `<p>The time is open again.${note}</p>${details(call)}`);
}

async function handleCallAnswer(request, env, id) {
  const token = await verifyLinkToken(env, new URL(request.url).searchParams.get("t") || "", [OWNER_KIND], id);
  if (!token || token.expired) return simplePage(403, "This link has expired", "<p>Reply to the caller from the request email instead.</p>");
  const call = await byId(env, id);
  if (!call) return simplePage(404, "Call not found", "<p>This request is no longer here.</p>");
  if (call.status !== "REQUESTED") return answeredPage(env, call);
  if (request.method !== "POST") {
    return simplePage(200, "Confirm this call?", `${details(call)}<form method="post"><button type="submit" name="answer" value="confirm">Confirm the call</button><button type="submit" name="answer" value="decline">I can't make it</button></form><p>Either way, ${escapeHtml(call.name)} gets an email right away.</p>`);
  }
  const answer = String((await request.formData().catch(() => new FormData())).get("answer") || "");
  if (!["confirm", "decline"].includes(answer)) return simplePage(400, "Nothing was changed", "<p>Go back and press one of the two buttons.</p>");
  const status = answer === "confirm" ? "CONFIRMED" : "DECLINED";
  const changed = await env.DB.prepare("UPDATE mm_calls SET status = ?, answered_at = ? WHERE id = ? AND status = 'REQUESTED'").bind(status, new Date().toISOString(), id).run();
  const now = await byId(env, id);
  if (!changed.meta.changes) return answeredPage(env, now);
  const sent = await emailAnswer(env, now, status === "CONFIRMED").catch(() => ({ ok: false }));
  return answeredPage(env, now, sent.ok ? " We've emailed them." : ` <strong>The email to them didn't send. Please write to ${escapeHtml(now.email)} yourself.</strong>`);
}

const icsText = (value) => String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsTime = (value) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
// Lines over 75 bytes are folded, as calendar apps expect.
function fold(line) {
  const out = []; let current = ""; let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 73) { out.push(current); current = " "; size = 1; }
    current += ch; size += n;
  }
  return [...out, current].join("\r\n");
}

function inviteFile(call, forOwner) {
  const title = forOwner ? `Call ${call.name}${call.business ? ` (${call.business})` : ""}` : "Call with Menu-made";
  const about = forOwner ? asText(rowsFor(call)) : `JP from Menu-made will call you at ${call.phone}.`;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MENU-MADE//Calls//EN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:menu-made-call-${call.id}`, `DTSTAMP:${icsTime(call.answered_at || call.created_at)}`, `DTSTART:${icsTime(call.start_at)}`,
    `DTEND:${icsTime(Date.parse(call.start_at) + MINUTES * 6e4)}`, `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(about)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(title)}`, "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
}

async function handleCallInvite(request, env, id) {
  const token = await verifyLinkToken(env, new URL(request.url).searchParams.get("t") || "", [OWNER_KIND, INVITE_KIND], id);
  const call = token && !token.expired ? await byId(env, id) : null;
  if (!call || call.status !== "CONFIRMED") return simplePage(404, "This link has expired", "<p>Reply to our email and we'll help.</p>");
  return new Response(inviteFile(call, token.k === OWNER_KIND), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="menu-made-call.ics"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

export { allTimes, callUrl, handleCallAnswer, handleCallInvite, handleCallRequest, handleCallTimes, pacificInstant, INVITE_KIND, OWNER_KIND };
