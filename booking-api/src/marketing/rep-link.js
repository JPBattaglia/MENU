// The rep mode link (owner, Dec 28, 2026: it no longer expires, and can be canceled).
//
// The link opens a small page of its own, GET /api/menu-preview/rep?rep=<key>, with no analytics or ad tags, so the key
// never sits in an address those tags record. The page saves the key on the device (localStorage mm-rep) and offers the
// two generators. It is safe to add to the Home Screen: opening it turns rep mode on again.
//
// Canceling every link that is out there: raise rep_link_version in worker_settings (no row means 1), then have a new
// one emailed from /api/menu-preview/rep-link. Links from before Dec 28, 2026 (?rep= on /online-menu, 120 days) keep
// working until they expire or the version is raised.
//
// Nothing a business receives (preview page, email, checkout) holds this key, and a preview's own token can't become it.
import { signLinkToken, verifyLinkToken } from "../lib/links.js";
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

const SITE = "https://menu-made.com";
const REP_KIND = "menu-rep";
const VERSION_KEY = "rep_link_version";
const FOREVER_DAYS = 36500;

// Menus and websites made in rep mode are both open this long (owner, Dec 28, 2026: "both last 10 days"), so a business
// can take the link home, edit and decide. Each keeps the end date it was made with.
const REP_DAYS = 10;
// Their pages give that date ("ends Jan 7") in place of a number of days, which would be wrong from the second day on.
const repEnds = (text, expiresAt) => String(text).replace(/\bends in \d+ days/g,
  () => `ends ${new Date(expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}`);

async function repVersion(env) {
  const row = await env.DB.prepare(`SELECT value FROM worker_settings WHERE key = ?`).bind(VERSION_KEY).first()
    .catch((error) => { if (/no such table/i.test(String(error?.message || error))) return null; throw error; }); // no table: never canceled
  const n = Number(row?.value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}
async function checkRep(env, token) {
  if (!token || !env.PRODUCTION_RUNNER_SECRET || !env.DB) return false;
  const version = await repVersion(env);
  const live = (p) => Boolean(p) && !p.expired;
  if (live(await verifyLinkToken(env, String(token), [REP_KIND], `owner-${version}`))) return true;
  return version === 1 && live(await verifyLinkToken(env, String(token), [REP_KIND], "owner"));
}
// The device itself is remembered in a cookie the pages can't read, never in a link: that is how the All formats sales
// page (rep-showcase.js) opens for the rep and stays out of the same preview's link when a business opens it.
const COOKIE = "mm_rep";
const cookieFor = (key) => `${COOKIE}=${key}; Path=/api/menu-preview; Max-Age=${key ? 400 * 86400 : 0}; HttpOnly; Secure; SameSite=Lax`;
const isRepDevice = (request, env) => {
  const key = (/(?:^|;\s*)mm_rep=([A-Za-z0-9_.-]+)/.exec(request.headers.get("Cookie") || "") || [])[1];
  return key ? isRep(env, key) : Promise.resolve(false);
};
const isRep = (env, token) => checkRep(env, token).catch(() => false);
const repUrl = async (env) => `${SITE}/api/menu-preview/rep?rep=${encodeURIComponent(await signLinkToken(env, { kind: REP_KIND, id: `owner-${await repVersion(env)}`, ttlDays: FOREVER_DAYS }))}`;

const page = (status, title, body, more = {}) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${title}</title><link rel="apple-touch-icon" href="/MENU=.png"><link rel="icon" type="image/png" href="/MENU=.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#003344;color:#fff;font:18px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{box-sizing:border-box;width:min(460px,100%);padding:32px 24px;text-align:center}img{width:84px;height:84px}h1{margin:14px 0 6px;font-size:28px}p{margin:0 0 22px;color:#d5eaec}a.b,button{display:block;box-sizing:border-box;width:100%;margin:0 0 14px;padding:18px;border:0;border-radius:14px;background:#00d6e6;color:#00222d;font-family:inherit;font-weight:700;font-size:20px;line-height:1.2;text-decoration:none;cursor:pointer}small{color:#a9c9cf}</style></head><body><main><img src="/MENU=.png" alt="">${body}</main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", ...more } });

async function handleRepOpen(request, env) {
  const key = new URL(request.url).searchParams.get("rep") || "";
  if (!await isRep(env, key)) {
    return page(410, "This rep link is off", `<h1>This rep link is off</h1><p>It was canceled or isn't complete. A new one can be sent to your Menu-made inbox.</p>
<form method="post" action="/api/menu-preview/rep-link"><button type="submit">Email me a new link</button></form>`);
  }
  // The key was verified above, so it holds only base64url characters and one dot.
  return page(200, "Rep mode", `<h1 id="t">Rep mode is on</h1><p id="n">Pick what to make for them.</p>
<a class="b" href="/online-menu#try-free">Make their menu</a><a class="b" href="/website-design#try-free">Make their website</a>
<small>Add this page to your Home Screen to open rep mode in one tap.</small>
<script>try{localStorage.setItem("mm-rep",${JSON.stringify(key)})}catch(e){document.getElementById("t").textContent="Rep mode can't turn on here";document.getElementById("n").textContent="This browser isn't saving anything for this site. Try a window that isn't private."}</script>`, { "Set-Cookie": cookieFor(key) });
}

// The pages ask this on opening, so "Rep mode is on" is only ever shown when it is true.
async function handleRepCheck(request, env) {
  let body = null; try { body = await request.json(); } catch { /* not JSON */ }
  try {
    const rep = await checkRep(env, body?.rep), res = json({ ok: true, rep });
    res.headers.append("Set-Cookie", cookieFor(rep ? String(body.rep) : ""));
    return res;
  } catch { return json({ ok: false }, 503); }
}

export { REP_DAYS, REP_KIND, checkRep, handleRepCheck, handleRepOpen, isRep, isRepDevice, repEnds, repUrl };
