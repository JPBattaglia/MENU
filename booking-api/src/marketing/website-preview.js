// Free Website Package preview (owner, Nov 5, 2026): like the free menu preview, a business sees its own phone-friendly
// website before paying ($299 since Nov 6, 2026: the generator shows every design (12 since Dec 2, 2026) and "Choose this site" opens checkout). Built with the paid product's own builder (producers/website/build.js) and copy writer,
// from what we can read, never invented: their menu (uploaded, or the menu file on their site), their current website's
// text, or their public listing (prospects with no website). It can't stand in for the product: every page carries a
// "Preview, not live" watermark and a bar, it can't be printed, it's noindex, and it ends (public: PREVIEW_HOURS,
// no open limit (owner, Nov 7, 2026); prospect emails and rep previews: PROSPECT_DAYS, so a rep can send the link on, Dec 8, 2026). "Choose this site" opens Your Website checkout with the business and
// email filled in and the chosen design attached (site_choice).
//
//   POST /api/website-preview/create   { request_id, email, business, website?, phone?, address?, hours?, rep?, tracking? }
//                                      request_id = the menu upload made a moment earlier through /api/inquiry
//                                      or { no_menu: true, website, ... } for a place with no menu (built from its website)
//   GET  /api/website-preview/view/<token>/<page>.html     the preview pages (relative links between them)
//   GET  /api/website-preview/handoff/<token>              -> { ok, business, email } for checkout
//   POST /api/system/prospects/site-demo  { id }           (prospect-drafts.yml OIDC) -> { ok, url } | { ok:false, skip }
import { logoBgSelect, logoMeasureScript } from "./logo-measure.js";
import { sandboxPass } from "../lib/owner-sandbox.js";
import { frameAware, wantsJson, preflight } from "./framed.js";
import { DRAFT_LOGO, DRAFT_PHOTO, customizeAware, draftPage } from "./customize-form.js";
import { STAMP_VERSION, watermarkLogo, LOGO_PLACEHOLDER } from "./logo-watermark.js";
import { LOGO_MODES, parseLogoInfo } from "../producers/menu-qr/design.js";
import { nowIso, parseJsonOrNull } from "../lib/http.js";
import { bytesToBase64 } from "../lib/util.js";
import { brandedEmailHtml, escapeHtml, sendTransactionalEmail } from "../lib/email.js";
import { MENU_FILE_TYPES, menuFileBlock, readMenuWithClaude } from "../producers/menu-qr/claude-reader.js";
import { extractReadableText } from "../producers/menu-qr/inputs.js";
import { buildSite, parseOfferings } from "../producers/website/build.js";
import { DESIGNS, LITERALS, buildDesignSite } from "../producers/website/templates/index.js";
import { SPOTS, spotPhotos } from "../producers/website/templates/common.js";
import { sniffImage } from "../producers/website/intake.js";
import { hexOk } from "../producers/website/styles.js";
import { writeCopy } from "../producers/website/copy.js";
import { generate } from "../ai/generate.js";
import { pausedForSale } from "../lib/switches.js";
import { verifyLinkToken } from "../lib/links.js";
import { ownerEmailAddress } from "../lib/config.js";
import { verifyRenderer } from "../producers/social-posts/render-jobs.js";
import { DRAFTS_AUDIENCE, DRAFTS_WORKFLOW } from "./prospects.js";
import { readProspectMenu } from "./demo-menu.js";
import { findSiteLook, pageHtml } from "./site-look.js";
import { planSite, readOnePage, finishedSite, PAGES_PER_CALL } from "./full-site.js";
import { lookupListing } from "./listing-lookup.js";
import { addMoodPhotos, hasSamplePhotos, ownPhotoCount } from "../producers/website/mood.js";

const PREVIEW_HOURS = 72;
const PROSPECT_DAYS = 21;
const PER_DAY = 20;              // each build is 1 to 3 Claude calls
const PER_NETWORK_DAY = 2;
const EMAIL_DAYS = 30;
const REP_PER_DAY = 40;
// Owner sandbox (owner, Nov 12, 2026): same rule as the menu previews (public-preview.js SANDBOX_PER_DAY).
const SANDBOX_PER_DAY = 40;
const UPLOAD_MAX_AGE_SECONDS = 2 * 3600;
const HANDOFF_DAYS = 14;
const SITE = "https://menu-made.com";
const MENU_TYPES = MENU_FILE_TYPES; // a Word .docx, a PDF or a photo (Word added Nov 25, 2026)
const SCANNER = /bot|crawl|spider|slurp|preview|scanner|proofpoint|mimecast|barracuda|safelinks|urldefense|headless|python|curl|wget|java\/|go-http|facebookexternalhit|slackbot|whatsapp|discord|skypeuripreview|outlook-ios-linkpreview/i;
const PAGE = /^(index|menu|services|about|gallery|contact)\.html$|^d\/[a-z]+(\/(index|menu|about|contact|p-[a-z0-9][a-z0-9-]{0,39}))?\.html$/;
const SITE_FILES_PRICE = "$299";
// Full site (owner, Dec 8, 2026): open to every visitor; Home, Menu, About and Contact are in the $299, and each extra
// page rebuilt from their website is $50 ("for every extra page that it has to generate"). Charged at checkout.
const EXTRA_PAGE_CENTS = 5000;
const extraPageCount = (site) => Math.min(30, Array.isArray(site?.extra_pages) ? site.extra_pages.length : 0);
const sitePrice = (site) => `$${(29900 + EXTRA_PAGE_CENTS * extraPageCount(site)) / 100}`;
// "Customize" (owner, Nov 6, 2026; was "Make it yours"): a logo, up to MAX_PHOTOS photos and a brand color, applied to every design.
const MAX_PHOTOS = 6;
const MAX_OWN_IMAGE = 5 * 1024 * 1024;
const IMG_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_CUSTOMIZE = 15;        // rebuilds per preview (no AI involved, just storage)
const MAX_SPOT_CHANGES = 60;     // "Change photo" picks per preview (also just storage)
const IMG = /^(logo|photo-[1-6]|mood-[1-6])\.(png|jpg|webp)$/;
const IMG_MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
const cleanText = (value, max) => String(value || "").replace(/[\r\x00]/g, "").trim().slice(0, max);
const oneLine = (value, max) => cleanText(value, max).replace(/\n/g, " ");
const hoursFromNow = (hours, now) => new Date(now + hours * 3600000).toISOString();
const viewUrl = (token) => `${SITE}/api/website-preview/view/${token}/d/${DESIGNS[0].key}/index.html`;
const designUrl = (token, key) => `${SITE}/api/website-preview/view/${token}/d/${key}/index.html`;
const chooseUrl = (token, key) => `${SITE}/contact.html?service=sitefiles&wpreview=${token}&design=${key}`;

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function count(env, sql, ...args) {
  return Number((await env.DB.prepare(sql).bind(...args).first())?.n || 0);
}

async function isRep(env, token) {
  if (!token || !env.PRODUCTION_RUNNER_SECRET) return false;
  const payload = await verifyLinkToken(env, String(token), ["menu-rep"], "owner").catch(() => null);
  return !!payload && !payload.expired;
}

// The menu read by Claude (menu-qr structure) as the builder's offerings text: "# Section" then "Name | desc | $price".
function offeringsFromMenu(menu) {
  const lines = [];
  for (const section of menu?.sections || []) {
    const items = (section.items || []).filter((i) => i?.name);
    if (!items.length) continue;
    lines.push(`# ${String(section.name || "Menu").replace(/[|#\n]/g, " ").trim().slice(0, 60)}`);
    for (const i of items.slice(0, 40)) {
      const parts = [String(i.name).replace(/[|\n]/g, " ").trim().slice(0, 80)];
      const description = String(i.description || "").replace(/[|\n]/g, " ").trim();
      const price = String(i.price || "").replace(/[|\n]/g, " ").trim();
      if (description) parts.push(description.slice(0, 200));
      if (price) parts.push(price.slice(0, 20));
      lines.push(parts.join(" | "));
    }
  }
  return lines.join("\n").slice(0, 4000);
}

// Facts from the business's current website: only what the page says (the copy checks hold every fact to it).
const FACTS_SCHEMA = {
  type: "object",
  properties: {
    about: { type: "string", description: "What the page says about the business, 1-4 sentences, in its own facts only. Empty if nothing." },
    phone: { type: "string", description: "The phone number exactly as shown, or empty." },
    address: { type: "string", description: "The street address exactly as shown, or empty." },
    hours: { type: "string", description: "Opening hours, one line per day or range like 'Mon-Fri: 11am-9pm', or empty." },
    offerings: { type: "string", description: "Menu items or services listed on the page, one per line as 'Name | short description | $price', sections started with '# Section'. Empty if none are listed." }
  },
  required: ["about", "phone", "address", "hours", "offerings"]
};
const FACTS_SYSTEM = "You read a small business's web page and copy out facts. Use ONLY what the page text says. Never guess, never fill a gap, never add a price or a dish that isn't written. Leave a field empty when the page doesn't say it.";

// General mode (owner, Dec 5, 2026: "do something similar for this and any other site in general with 12 templates"):
// a business that isn't food or drink. What it offers (services, programs, classes…) takes the Menu page's place,
// under a heading that fits it.
const GENERAL_SCHEMA = {
  type: "object",
  properties: {
    ...FACTS_SCHEMA.properties,
    hours: { type: "string", description: "Opening hours, office hours or regular service/class times, one line per day or range like 'Mon-Fri: 9am-5pm', or empty." },
    offerings: { type: "string", description: "What the business offers as listed on the page (services, programs, classes, events, products), one per line as 'Name | short description | $price' (price only if written), grouped with '# Section' lines. Empty if none are listed." },
    offer_label: { type: "string", description: "A one or two word page heading for those offerings that suits this business, e.g. Services, Programs, Classes, Treatments, Our work. Empty if there are no offerings." },
    business_type: { type: "string", description: "What kind of organization or business this is, in 1-4 plain words, e.g. synagogue, hair salon, law firm, yoga studio." }
  },
  required: ["about", "phone", "address", "hours", "offerings", "offer_label", "business_type"]
};
const GENERAL_SYSTEM = FACTS_SYSTEM.replace("never add a price or a dish that isn't written", "never add a price, a service or a program that isn't written");

async function factsFromWebsite(env, url, scope, deps = {}, { general = false } = {}) {
  let target;
  try { target = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); } catch { return null; }
  // Some sites turn away anything that isn't a browser (Am Tikvah's, Dec 5, 2026: "406"): then pageHtml opens the
  // page in Cloudflare's browser, the same way the logo and photos are found.
  const fetcher = deps.fetcher || fetch;
  const response = await fetcher(target.toString(), { headers: { "User-Agent": "Menu-Made-Automation/1.0", Accept: "text/html" }, redirect: "follow" }).catch(() => null);
  let html = response?.ok && /text\/html/i.test(response.headers.get("content-type") || "") ? await response.text() : "";
  if (!html) html = (await pageHtml(target, env, fetcher).catch(() => null))?.html || "";
  if (!html) return null;
  const text = extractReadableText(html).slice(0, 12000);
  if (text.length < 80) return null;
  const result = await generate(env, { purpose: "website_preview_facts", system: general ? GENERAL_SYSTEM : FACTS_SYSTEM, prompt: `WEB PAGE TEXT (${target.hostname}):\n${text}`, schema: general ? GENERAL_SCHEMA : FACTS_SCHEMA, scope, maxTokens: 2500 }, deps.generate);
  const out = result.output || {};
  return { about: cleanText(out.about, 1500), phone: oneLine(out.phone, 30), address: oneLine(out.address, 160), hours: cleanText(out.hours, 400), offerings: cleanText(out.offerings, 4000),
    ...(general ? { offer_label: offerLabel(out.offer_label), business_type: oneLine(out.business_type, 40) } : {}), source_text: text };
}

// A short page heading for a general business's offerings ("Programs"), or "" to use "Services".
function offerLabel(value) {
  const v = oneLine(value, 24).replace(/[^\p{L}\p{N} &'-]/gu, "").trim();
  return /^\p{L}/u.test(v) && v.split(/\s+/).length <= 3 ? v.charAt(0).toUpperCase() + v.slice(1) : "";
}

// The preview bar, a watermark on every screen, no printing, noindex. Same rules as the menu preview.
function wrapPage(html, token, { prospect = false } = {}) {
  const mark = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><text x="130" y="90" text-anchor="middle" transform="rotate(-24 130 80)" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#071f2c" fill-opacity=".13">PREVIEW · NOT LIVE</text></svg>`);
  const bar = `<aside class="mm-preview" role="note" aria-label="About this preview">
  <p><strong>${prospect ? "A private preview made for you by Menu-made." : "Your free website preview."}</strong> It isn't live and ends ${prospect ? `in ${PROSPECT_DAYS} days` : `in ${PREVIEW_HOURS / 24} days`}. Pick the design you like: ${SITE_FILES_PRICE} for the whole site, or we host it.</p>
  <a href="${escapeHtml(viewUrl(token))}">See it in ${DESIGNS.length} designs</a>
</aside>`;
  const style = `<style>
  body { padding-bottom: 150px; }
  body::after { content: ""; position: fixed; inset: 0; z-index: 4; pointer-events: none; background-image: url("data:image/svg+xml,${mark}"); }
  .mm-preview { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 18px; padding: 14px 18px calc(14px + env(safe-area-inset-bottom)); background: #071f2c; color: #e8f6f7; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 -4px 18px rgba(0,0,0,.18); }
  .mm-preview p { margin: 0; max-width: 560px; }
  .mm-preview a { flex: none; padding: 11px 18px; border-radius: 6px; background: #00a7b5; color: #fff; font-weight: 700; text-decoration: none; }
  @media print { body > * { display: none !important; } body::before { content: "This is a preview from menu-made.com and can't be printed."; display: block; padding: 40px; font: 18px system-ui, sans-serif; } }
</style>`;
  return html.replace("</head>", () => `<meta name="robots" content="noindex,nofollow">\n${style}\n</head>`).replace(/<body([^>]*)>/, (match, attrs) => `<body${attrs}>\n${bar}`);
}

// The site generator (owner, Nov 6, 2026): the same business in each of the designs. "Generate site" goes to the
// next design, "Choose this site" goes to checkout with that design. Same watermark, noindex and no-print rules.
// Customize details (owner, Nov 6, 2026): motto, About text, contact details, social links and an order/booking
// link, on top of the logo, photos and color. Used in the generator's popup and on the after-purchase page.
const SOCIAL_FIELDS = [
  ["instagram", "Instagram", ["instagram.com"], "https://www.instagram.com/"],
  ["facebook", "Facebook", ["facebook.com", "fb.com"], ""],
  ["tiktok", "TikTok", ["tiktok.com"], "https://www.tiktok.com/@"],
  ["yelp", "Yelp", ["yelp.com"], ""]
];
const ORDER_LABELS = ["Order online", "Book a table", "Book now"];
// General mode (owner, Dec 5, 2026): the main button of a business that isn't food or drink.
const GENERAL_LABELS = ["Book now", "Book an appointment", "Donate", "Join us", "Register", "Contact us"];
const labelsFor = (site) => (site?.kind === "services" ? GENERAL_LABELS : ORDER_LABELS);
// Private events on or off for every design (templates/common.js siteData): their choice, else on only with no menu.
const eventsOn = (site) => (typeof site.events === "boolean" ? site.events : site.kind !== "services" && !parseOfferings(site.offerings).length);
const aboutText = (site, copy) => site.about_text || (copy?.about || []).join("\n\n");
// Section headings and the "Please drink responsibly" footer note (owner, Dec 8, 2026): some designs were written for
// bars ("The bar", "Pull up a stool"). Changed with the preview's "Edit text" buttons, not in Customize (owner: "that
// way we're not crowding the customize window"); a heading set there replaces that heading in every design.
const HEADING_KEYS = ["menu", "about", "visit"];
const drinkNoteOn = (site) => (typeof site.drink_note === "boolean" ? site.drink_note : site.kind !== "services");

function detailFields(site = {}, copy = {}) {
  const v = (x) => escapeHtml(x || "");
  const field = (name, label, value, attrs = "", hint = "") => `<label>${label}${hint ? ` <small>${hint}</small>` : ""}<input name="${name}" value="${v(value)}" ${attrs}></label>`;
  return `<details class="mm-own-group" name="mm-own-g"><summary>Motto and About</summary>
  ${field("motto", "Motto", site.motto || copy.tagline, 'maxlength="80"', "(the line under your name)")}
  <label>About your business <small>(blank line between paragraphs)</small><textarea name="about" rows="5" maxlength="1500">${v(aboutText(site, copy))}</textarea></label></details>
  <details class="mm-own-group" name="mm-own-g"><summary>Contact details</summary>
  ${field("phone", "Phone", site.phone, 'type="tel" maxlength="30"')}
  ${field("email", "Email", site.email, 'type="email" maxlength="150"', "(shown on your Contact page)")}
  ${field("address", "Address", site.address, 'maxlength="150"')}
  <label>Hours <small>(one line per day or group, e.g. Mon-Fri: 8am-3pm)</small><textarea name="hours" rows="4" maxlength="400">${v(site.hours)}</textarea></label></details>
  <details class="mm-own-group" name="mm-own-g"><summary>Social and order links</summary>
  ${SOCIAL_FIELDS.map(([name, label]) => field(name, label, site[name], 'inputmode="url" maxlength="300"', name === "instagram" || name === "tiktok" ? "(link or @name)" : "(link)")).join("\n  ")}
  ${field("order_url", site.kind === "services" ? "Main button link" : "Order or booking link", site.order_url, 'type="url" inputmode="url" maxlength="300"', site.kind === "services" ? "(booking, donation or sign-up page)" : "(DoorDash, Toast, OpenTable…)")}
  <label>Button says <select name="order_label">${labelsFor(site).map((l) => `<option${(site.order_label || labelsFor(site)[0]) === l ? " selected" : ""}>${l}</option>`).join("")}</select></label></details>
  <details class="mm-own-group" name="mm-own-g"><summary>Private events</summary>
  <input type="hidden" name="events" value="0"><label class="mm-own-check"><input type="checkbox" name="events" value="1"${eventsOn(site) ? " checked" : ""}> We host private events (shows an events section and button in every design)</label>
  ${field("events_url", "Event booking link", site.events_url, 'type="url" inputmode="url" maxlength="300"', "(optional: PerfectVenue, Tripleseat…; blank sends guests to your Contact page)")}</details>`;
}

function linkFrom(raw, hosts, handleBase) {
  let v = String(raw || "").trim();
  if (!v) return { value: "" };
  if (v.length > 300) return { error: "That link is too long." };
  if (handleBase && /^@?[A-Za-z0-9._]{1,30}$/.test(v)) return { value: handleBase + v.replace(/^@/, "") };
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  let url;
  try { url = new URL(v); } catch { return { error: `"${String(raw).slice(0, 60)}" isn't a web link.` }; }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return { error: `"${String(raw).slice(0, 60)}" isn't a web link.` };
  url.protocol = "https:";
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (hosts.length && !hosts.some((h) => host === h || host.endsWith(`.${h}`))) return { error: `That doesn't look like a ${hosts[0].split(".")[0]} link.` };
  return { value: url.toString() };
}
const oneLineText = (v, max) => String(v ?? "").replace(/[\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const multiLineText = (v, max) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0b-\x1f]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

// Text fields from a Customize form, set on `site` in place; fields not in the form are left alone.
function applyDetails(site, form) {
  if (form.has("motto")) site.motto = oneLineText(form.get("motto"), 80);
  if (form.has("about")) site.about_text = multiLineText(form.get("about"), 1500);
  if (form.has("phone")) site.phone = oneLineText(form.get("phone"), 30);
  if (form.has("address")) site.address = oneLineText(form.get("address"), 150);
  if (form.has("hours")) site.hours = multiLineText(form.get("hours"), 400);
  if (HEADING_KEYS.some((key) => form.has(`head_${key}`))) {
    const heads = { ...(site.headings || {}) };
    for (const key of HEADING_KEYS) if (form.has(`head_${key}`)) heads[key] = oneLineText(form.get(`head_${key}`), 40);
    site.headings = heads;
  }
  if (form.has("drink_note")) site.drink_note = form.getAll("drink_note").includes("1");
  if (form.has("email")) {
    const email = oneLineText(form.get("email"), 150).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address doesn't look right.", field: "email" };
    site.email = email;
  }
  for (const [name, label, hosts, handleBase] of SOCIAL_FIELDS) {
    if (!form.has(name)) continue;
    const r = linkFrom(form.get(name), hosts, handleBase);
    if (r.error) return { error: `${label}: ${r.error}`, field: name };
    site[name] = r.value;
  }
  if (form.has("order_url")) {
    const r = linkFrom(form.get("order_url"), [], "");
    if (r.error) return { error: `Order or booking link: ${r.error}`, field: "order_url" };
    site.order_url = r.value;
  }
  if (form.has("events")) site.events = form.getAll("events").includes("1");
  if (form.has("events_url")) {
    const r = linkFrom(form.get("events_url"), [], "");
    if (r.error) return { error: `Event booking link: ${r.error}`, field: "events_url" };
    site.events_url = r.value;
  }
  if (form.has("order_label")) site.order_label = labelsFor(site).includes(form.get("order_label")) ? form.get("order_label") : labelsFor(site)[0];
  return {};
}

// "Hide the name" (owner, Nov 7, 2026): many logos are the name, so the name showed twice. The hidden "0" tells a form
// that has the box apart from one that doesn't, since an unticked box sends nothing.
function hideNameField(site = {}, { style = "", boxStyle = "" } = {}) {
  return `<input type="hidden" name="hide_name" value="0"><label class="mm-own-check"${style ? ` style="${style}"` : ""}><input type="checkbox" name="hide_name" value="1"${site.hide_name ? " checked" : ""}${boxStyle ? ` style="${boxStyle}"` : ""}> Hide the business name (my logo shows it)</label>`;
}

function ownPanel(token, key, site = {}, copy = {}) {
  const n = ownPhotoCount(site), brand = hexOk(site.brand) ? String(site.brand).toLowerCase() : "";
  const have = [site.logo ? "your logo" : "", n ? `${n} photo${n === 1 ? "" : "s"}` : "", brand ? "your color" : ""].filter(Boolean);
  const sample = hasSamplePhotos(site) ? " The photos are samples until you add yours." : "";
  // A popup in the middle of the screen, opened by the "Customize" button in the bar (owner, Nov 6, 2026). Rebuilding
  // every design takes a while, so sending shows a "please wait" panel in place of the form until the page reloads.
  return `<dialog class="mm-own" id="mm-own" aria-labelledby="mm-own-title" onclick="if (event.target === this) this.close()"><div class="mm-own-box">
  <div class="mm-own-head"><h2 id="mm-own-title">Customize your site</h2><button type="button" class="mm-own-x" aria-label="Close" onclick="this.closest('dialog').close()">&times;</button></div>
  <form method="post" enctype="multipart/form-data" action="/api/website-preview/customize/${token}" onsubmit="var b = this.parentNode; b.classList.add('busy'); b.querySelector('.mm-own-busy').hidden = false; this.hidden = true; b.closest('dialog').addEventListener('cancel', function (e) { e.preventDefault(); });">
  <input type="hidden" name="design" value="${escapeHtml(key)}">
  <p class="mm-own-now">${have.length ? `Using ${escapeHtml(have.join(", "))}. A new logo replaces the old one; new photos go first and the others stay.` : "Add your logo, photos, color and details. Every design updates."}${sample}</p>
  <details class="mm-own-group" name="mm-own-g" open><summary>Logo and name</summary>
  <label>Logo <small>(PNG, JPG or WebP)</small><input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
  <input type="hidden" name="logo_info" value="">
  <label>Logo background <small>(Automatic picks one per design so the logo stands out)</small>${logoBgSelect(site.logo_bg)}</label>
  ${hideNameField(site)}</details>
  <details class="mm-own-group" name="mm-own-g"><summary>Photos and color</summary>
  <label>Photos <small>(up to ${MAX_PHOTOS}, 5 MB each)</small><input type="file" name="photos" accept="image/png,image/jpeg,image/webp" multiple></label>
  <label class="mm-own-color">Brand color <input type="color" name="brand" value="${brand || "#00a7b5"}"></label>
  <label class="mm-own-check"><input type="checkbox" name="use_brand" value="1"${brand ? " checked" : ""}> Use this color</label></details>
  ${detailFields(site, copy)}
  <button type="submit">Update all ${DESIGNS.length} designs</button>
  </form>
  <div class="mm-own-busy" role="status" aria-live="polite" hidden><span class="mm-spin" aria-hidden="true"></span><p><strong>Updating all ${DESIGNS.length} designs…</strong></p><p>Adding your logo, photos and color to every design. This can take up to a minute. Keep this page open: it reloads by itself when they're ready.</p></div>
  </div></dialog>
  ${logoMeasureScript("#mm-own input[name=logo]")}
  <script>window.addEventListener("pageshow", function () { var b = document.querySelector(".mm-own-box"); if (!b) return; b.classList.remove("busy"); b.querySelector("form").hidden = false; b.querySelector(".mm-own-busy").hidden = true; });</script>`;
}

// "Change photo" (owner, Dec 5, 2026: "maybe each page top image could include a small button to choose another image
// available"). On the preview only: a small button on each photo spot (the top of every page and Home's About photo)
// opens their photos; the one picked goes in that spot in all designs, and the photo that was there takes its place.
// The page bands can also have no photo. Nothing here reaches the bought site (buildDesignSite marks spots only for
// the preview).
const SPOT_LABELS = { home: "the top of your Home page", home2: "the About section of your Home page", menu: "the top of your Menu page", about: "the top of your About page", contact: "the top of your Contact page" };
function photoPicker(token, designKey, site) {
  const photos = (site?.photos || []).filter((p) => p && p.path);
  if (!photos.length) return "";
  const data = { url: `${SITE}/api/website-preview/photo/${token}`, design: designKey, photos: photos.map((p) => p.path), current: spotPhotos(site || {}), labels: SPOT_LABELS, bands: ["menu", "about", "contact"] };
  const cam = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
  return `<dialog class="mm-pick" id="mm-pick" aria-labelledby="mm-pick-h"><div class="mm-pick-head"><h2 id="mm-pick-h">Choose a photo</h2><button type="button" class="mm-pick-x" aria-label="Close">×</button></div>
<p class="mm-pick-for"></p><div class="mm-pick-grid"></div><div class="mm-pick-busy" role="status" aria-live="polite" hidden><span class="mm-spin" aria-hidden="true"></span><p><strong>Updating all ${DESIGNS.length} designs…</strong></p></div><p class="mm-pick-err" role="alert" hidden></p></dialog>
<script>(function () {
  var D = ${JSON.stringify(data).replace(/</g, "\\u003c")}, CAM = ${JSON.stringify(cam)};
  var dlg = document.getElementById("mm-pick"), grid = dlg.querySelector(".mm-pick-grid"), busy = dlg.querySelector(".mm-pick-busy"), err = dlg.querySelector(".mm-pick-err"), forP = dlg.querySelector(".mm-pick-for");
  var btns = [];
  // Each button sits on its photo's top-right corner in page coordinates, so it scrolls with the photo (owner, Dec 5, 2026:
  // it used to stick to the top of the screen while scrolling). Re-placed only when the layout changes, never on scroll.
  function place() {
    btns.forEach(function (b) {
      var r = b._img.getBoundingClientRect();
      if (!r.width || !r.height) { b.style.display = "none"; return; }
      b.style.display = "";
      var top = r.top + window.scrollY + 10, left = r.right + window.scrollX - b.offsetWidth - 10;
      b.style.top = top + "px"; b.style.left = Math.max(left, r.left + window.scrollX + 10) + "px";
    });
  }
  function close() { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
  dlg.querySelector(".mm-pick-x").onclick = close;
  function send(body) {
    grid.hidden = true; busy.hidden = false; err.hidden = true;
    var form = body instanceof FormData;
    fetch(D.url, { method: "POST", headers: form ? { "Accept": "application/json" } : { "Content-Type": "application/json", "Accept": "application/json" }, body: form ? body : JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (a) { if (!a.ok) throw new Error(a.error || "That didn't work."); location.reload(); })
      .catch(function (e) { busy.hidden = true; grid.hidden = false; err.textContent = e.message || "That didn't work. Try again."; err.hidden = false; });
  }
  function choose(spot, value) {
    if (value === D.current[spot]) { close(); return; }
    send({ design: D.design, spot: spot, photo: value });
  }
  // A photo at most 2000 px on its long side, as a JPEG (a phone photo is often over the 5 MB limit).
  function shrink(file) {
    return new Promise(function (done) {
      if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0) return done(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        if (s === 1 && file.size < 4500000) { URL.revokeObjectURL(url); return done(file); }
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { done(b ? new File([b], (file.name || "photo").split(".")[0] + ".jpg", { type: "image/jpeg" }) : file); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); done(file); };
      img.src = url;
    });
  }
  function upload(files) {
    if (!files.length) return;
    if (files.length > ${MAX_PHOTOS}) { err.textContent = "Choose up to ${MAX_PHOTOS} photos."; err.hidden = false; return; }
    grid.hidden = true; busy.hidden = false; err.hidden = true;
    Promise.all(files.map(shrink)).then(function (list) {
      var f = new FormData(); f.append("design", D.design); list.forEach(function (x) { f.append("photos", x); });
      send(f);
    });
  }
  function open(spot) {
    forP.textContent = "For " + D.labels[spot] + ", in every design. The photo there now moves to where this one was.";
    grid.innerHTML = ""; grid.hidden = false; busy.hidden = true; err.hidden = true;
    D.photos.forEach(function (path, i) {
      var cell = document.createElement("div"); cell.className = "mm-pick-cell";
      var b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", String(D.current[spot] === path)); b.setAttribute("aria-label", "Use photo " + (i + 1));
      var im = document.createElement("img"); im.src = path; im.alt = ""; b.appendChild(im);
      b.onclick = function () { choose(spot, path); };
      // Remove: a first tap asks, a second takes the photo out of every design.
      var x = document.createElement("button"); x.type = "button"; x.className = "mm-pick-rm"; x.textContent = "Remove"; x.setAttribute("aria-label", "Remove photo " + (i + 1));
      x.onclick = function (e) { e.stopPropagation(); if (x.dataset.sure) send({ design: D.design, action: "remove", photo: path }); else { x.dataset.sure = "1"; x.textContent = "Remove from all designs?"; } };
      cell.appendChild(b); cell.appendChild(x); grid.appendChild(cell);
    });
    // Upload: new photos go first (up to ${MAX_PHOTOS} in all). Big phone photos are made smaller here before they go.
    var up = document.createElement("label"); up.className = "mm-pick-up";
    up.innerHTML = '<input type="file" accept="image/png,image/jpeg,image/webp" multiple><span>+ Upload photos</span><small>Up to ${MAX_PHOTOS} in all; new ones go first</small>';
    up.querySelector("input").onchange = function (e) { upload([].slice.call(e.target.files || [])); };
    grid.appendChild(up);
    if (D.bands.indexOf(spot) >= 0) {
      var n = document.createElement("button"); n.type = "button"; n.textContent = "No photo"; n.setAttribute("aria-pressed", String(D.current[spot] === ""));
      n.onclick = function () { choose(spot, "none"); }; grid.appendChild(n);
    }
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function start() {
  document.querySelectorAll("img[data-spot]").forEach(function (img) {
    var b = document.createElement("button"); b.type = "button"; b.className = "mm-spot-btn"; b.innerHTML = CAM + "<span>Change photo</span>"; b._img = img;
    b.onclick = function () { open(img.getAttribute("data-spot")); };
    document.body.appendChild(b); btns.push(b);
  });
  // A page band with "No photo" has no image to sit on: its button goes at the top of the page instead
  // (top-right of <main>, placed the same way as the photo buttons, so it scrolls with the page too).
  var path = location.pathname.split("/").pop() || "index.html", band = { "menu.html": "menu", "about.html": "about", "contact.html": "contact" }[path];
  if (band && !document.querySelector('img[data-spot="' + band + '"]') && D.photos.length) {
    var main = document.querySelector("main"), b = document.createElement("button"); b.type = "button"; b.className = "mm-spot-btn"; b.innerHTML = CAM + "<span>Add a photo here</span>"; b._img = main || document.body;
    b.onclick = function () { open(band); }; document.body.appendChild(b); btns.push(b);
  }
  place(); window.addEventListener("load", place); window.addEventListener("resize", place);
  if (window.ResizeObserver) new ResizeObserver(place).observe(document.body);
  }
  // This script sits at the top of <body>, before the page's own images: start once the page is read.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();</script>`;
}

// "Edit text" (owner, Dec 8, 2026: "similar to the change photo buttons over each pic, let there be a edit text button on
// all the areas that have text"). On the preview only: a button on each area (the top of Home, the menu, About,
// Contact, the header and the footer) opens that area's words: the business's own (name, line under the name, intro,
// About, menu items, contact details, the section heading, which change every design) and this design's own small
// wording marked data-t (labels, buttons, small lines; templates/index.js LITERALS), which change this design only.
const TEXT_AREAS = [
  ["[data-hero]", "Top of your Home page", ["name", "tagline", "intro"]],
  ["header", "Top bar", []],
  ["#menu", "Your menu", ["head:menu", "offerings"]],
  ["#about", "About", ["head:about", "about"]],
  ["#visit", "Contact", ["head:visit", "phone", "address", "hours", "email"]],
  ["footer", "Bottom of the page", ["drink_note"]]
];
const TEXT_MAX = { name: 80, tagline: 80, intro: 400, about: 1500, offerings: 8000, head: 40, lit: 60, phone: 30, address: 150, hours: 400, email: 150 };
const MAX_TEXT_CHANGES = 100;     // "Edit text" saves per preview (each rebuilds the 12 designs)
function textEditor(token, designKey, site, copy) {
  if (!site || !copy) return "";
  const services = site.kind === "services";
  const fields = {
    name: { label: "Business name", value: site.name || "", max: TEXT_MAX.name },
    tagline: { label: "Line under your name", value: site.motto || copy.tagline || "", max: TEXT_MAX.tagline },
    intro: { label: "Short intro", value: site.intro_text || copy.intro || "", max: TEXT_MAX.intro, rows: 3 },
    about: { label: "About your business", hint: "Blank line between paragraphs. Every design.", value: aboutText(site, copy), max: TEXT_MAX.about, rows: 7 },
    offerings: { label: services ? "What you offer" : "Menu items", hint: "A section name on its own line starting with #, then one item per line: Name | description | $price", value: site.offerings || "", max: TEXT_MAX.offerings, rows: 12 },
    phone: { label: "Phone", value: site.phone || "", max: TEXT_MAX.phone },
    address: { label: "Address", value: site.address || "", max: TEXT_MAX.address },
    hours: { label: "Hours", hint: "One line per day or group, like Mon-Fri: 8am-3pm", value: site.hours || "", max: TEXT_MAX.hours, rows: 4 },
    email: { label: "Email", hint: "Shown on your Contact page", value: site.email || "", max: TEXT_MAX.email },
    ...Object.fromEntries(HEADING_KEYS.map((k) => [`head:${k}`, { label: "Section heading", hint: "Every design. Blank keeps each design's own.", value: site.headings?.[k] || "", max: TEXT_MAX.head }])),
    ...(services ? {} : { drink_note: { label: "Show \"Please drink responsibly\" (bar designs)", check: true, value: drinkNoteOn(site) } })
  };
  const data = { url: `${SITE}/api/website-preview/text/${token}`, design: designKey, areas: TEXT_AREAS, fields, lit: site.texts?.[designKey] || {}, max: TEXT_MAX.lit };
  const pen = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>`;
  return `<dialog class="mm-pick mm-txt" id="mm-txt" aria-labelledby="mm-txt-h"><div class="mm-pick-head"><h2 id="mm-txt-h">Edit text</h2><button type="button" class="mm-pick-x" aria-label="Close">×</button></div>
<form class="mm-txt-form" novalidate></form><div class="mm-pick-busy" role="status" aria-live="polite" hidden><span class="mm-spin" aria-hidden="true"></span><p><strong>Updating all ${DESIGNS.length} designs…</strong></p></div><p class="mm-pick-err" role="alert" hidden></p></dialog>
<script>(function () {
  var D = ${JSON.stringify(data).replace(/</g, "\\u003c")}, PEN = ${JSON.stringify(pen)};
  var dlg = document.getElementById("mm-txt"), form = dlg.querySelector("form"), busy = dlg.querySelector(".mm-pick-busy"), err = dlg.querySelector(".mm-pick-err"), title = dlg.querySelector("h2");
  var btns = [];
  // Each button goes where it covers no words (owner, Dec 8, 2026: "the edit text button is over the text so the text
  // is illegible"): the area's top-left or top-right corner inside it, else on its top edge, else just above it, and
  // never on a Change photo button or another Edit text button. Placed in page coordinates, so it scrolls with the page.
  var WORDS = "h1,h2,h3,h4,p,li,dt,dd,small,label,blockquote,figcaption,a,span,strong,em,b,td,th";
  function wordRects() {
    var out = [];
    [].forEach.call(document.querySelectorAll(WORDS), function (n) {
      if (n.closest(".mm-gen, dialog, .mm-spot-btn")) return;
      var own = false; for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && c.nodeValue.trim()) { own = true; break; }
      if (!own) return;
      var r = n.getBoundingClientRect(); if (r.width && r.height) out.push({ l: r.left + window.scrollX, t: r.top + window.scrollY, r: r.right + window.scrollX, b: r.bottom + window.scrollY });
    });
    return out;
  }
  function hits(box, list) { return list.some(function (o) { return box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t; }); }
  function place() {
    var words = wordRects(), taken = [];
    [].forEach.call(document.querySelectorAll(".mm-spot-btn:not(.mm-txt-btn)"), function (n) { var r = n.getBoundingClientRect(); if (r.width) taken.push({ l: r.left + window.scrollX, t: r.top + window.scrollY, r: r.right + window.scrollX, b: r.bottom + window.scrollY }); });
    btns.forEach(function (b) {
      var r = b._area.getBoundingClientRect();
      if (!r.width || !r.height) { b.style.display = "none"; return; }
      b.style.display = "";
      var w = b.offsetWidth, h = b.offsetHeight, L = r.left + window.scrollX, R = r.right + window.scrollX, T = r.top + window.scrollY;
      var spots = [[L + 10, T + 10], [R - w - 10, T + 10], [L + 10, T - h / 2], [R - w - 10, T - h / 2], [L + 10, T - h - 6], [R - w - 10, T - h - 6]];
      var pick = spots[2];
      for (var i = 0; i < spots.length; i++) {
        var x = Math.max(4, spots[i][0]), y = Math.max(4, spots[i][1]), box = { l: x - 4, t: y - 4, r: x + w + 4, b: y + h + 4 };
        if (!hits(box, words) && !hits(box, taken)) { pick = [x, y]; break; }
      }
      b.style.left = pick[0] + "px"; b.style.top = pick[1] + "px";
      taken.push({ l: pick[0], t: pick[1], r: pick[0] + w, b: pick[1] + h });
    });
  }
  function close() { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
  dlg.querySelector(".mm-pick-x").onclick = close;
  function row(key, f, current) {
    var lab = document.createElement("label"); lab.className = f.check ? "mm-own-check" : "";
    if (f.check) {
      var c = document.createElement("input"); c.type = "checkbox"; c.name = key; c.checked = !!f.value; lab.appendChild(c); lab.appendChild(document.createTextNode(" " + f.label)); return lab;
    }
    lab.appendChild(document.createTextNode(f.label));
    if (f.hint) { var sm = document.createElement("small"); sm.textContent = " (" + f.hint + ")"; lab.appendChild(sm); }
    var i = document.createElement(f.rows ? "textarea" : "input"); i.name = key; i.value = f.value || ""; i.maxLength = f.max || 200;
    if (f.rows) i.rows = f.rows; if (current) i.placeholder = current;
    lab.appendChild(i); return lab;
  }
  function open(area, el) {
    title.textContent = "Edit text: " + area[1];
    form.innerHTML = ""; form.hidden = false; busy.hidden = true; err.hidden = true;
    area[2].forEach(function (key) {
      var f = D.fields[key]; if (!f) return;
      var current = "";
      if (key.indexOf("head:") === 0) { var h = el.querySelector("h2"); if (!h) return; current = h.textContent.trim(); }
      form.appendChild(row(key, f, current));
    });
    var seen = {};
    [].forEach.call(el.querySelectorAll("[data-t^='lit:']"), function (n) {
      var def = n.getAttribute("data-t").slice(4), t = document.createElement("textarea"); t.innerHTML = def; def = t.value;
      if (seen[def]) return; seen[def] = 1;
      form.appendChild(row("lit:" + def, { label: "\u201c" + def + "\u201d", hint: "This design only. Blank puts back the original.", value: D.lit[def] || "", max: D.max }, n.textContent.trim()));
    });
    if (!form.children.length) return;
    var go = document.createElement("button"); go.type = "submit"; go.textContent = "Save in all ${DESIGNS.length} designs"; form.appendChild(go);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  form.onsubmit = function (e) {
    e.preventDefault();
    var out = {};
    [].forEach.call(form.elements, function (i) { if (!i.name) return; out[i.name] = i.type === "checkbox" ? i.checked : i.value; });
    form.hidden = true; busy.hidden = false; err.hidden = true;
    fetch(D.url, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ design: D.design, fields: out }) })
      .then(function (r) { return r.json(); })
      .then(function (a) { if (!a.ok) throw new Error(a.error || "That didn't work."); location.reload(); })
      .catch(function (x) { busy.hidden = true; form.hidden = false; err.textContent = x.message || "That didn't work. Try again."; err.hidden = false; });
  };
  function start() {
    D.areas.forEach(function (area) {
      [].forEach.call(document.querySelectorAll(area[0]), function (el) {
        if (el.closest(".mm-gen, dialog")) return;
        if (area[0] === "header" && el.closest("[data-hero]")) return;
        var has = area[2].some(function (k) { return k.indexOf("head:") === 0 ? !!el.querySelector("h2") : !!D.fields[k]; }) || el.querySelector("[data-t^='lit:']");
        if (!has) return;
        var b = document.createElement("button"); b.type = "button"; b.className = "mm-spot-btn mm-txt-btn"; b.innerHTML = PEN + "<span>Edit text</span>"; b._area = el;
        b.onclick = function () { open(area, el); };
        document.body.appendChild(b); btns.push(b);
      });
    });
    place(); window.addEventListener("load", place); window.addEventListener("resize", place);
    if (window.ResizeObserver) new ResizeObserver(place).observe(document.body);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();</script>`;
}

// "Edit text": POST JSON { design, fields: { key: value } } -> the business's words (every design) and this design's
// own small wording, then rebuilds the designs and answers { ok }.
async function handleWebsitePreviewText(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  const oops = (error, status = 400) => json({ ok: false, error }, status);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return oops("This preview has ended.", 410);
  const row = await env.DB.prepare(`SELECT source, status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return oops("This preview has ended.", 410);
  const data = parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${token}/data.json`))?.text());
  if (!data?.site || !data?.copy) return oops("This preview has ended.", 410);
  if (Number(data.text_changes || 0) >= MAX_TEXT_CHANGES) return oops("This preview has had as many text changes as a preview allows.");
  const body = await request.json().catch(() => null);
  const design = DESIGNS.find((d) => d.key === body?.design);
  const f = body?.fields && typeof body.fields === "object" ? body.fields : null;
  if (!design || !f) return oops("Nothing to save.");
  const has = (k) => Object.prototype.hasOwnProperty.call(f, k);
  const site = { ...data.site, headings: { ...(data.site.headings || {}) }, texts: { ...(data.site.texts || {}) } };
  if (has("name")) { const v = oneLineText(f.name, TEXT_MAX.name); if (!v) return oops("The business name can't be blank."); site.name = v; }
  if (has("tagline")) site.motto = oneLineText(f.tagline, TEXT_MAX.tagline);
  if (has("intro")) site.intro_text = multiLineText(f.intro, TEXT_MAX.intro);
  if (has("about")) site.about_text = multiLineText(f.about, TEXT_MAX.about);
  if (has("offerings")) site.offerings = multiLineText(f.offerings, TEXT_MAX.offerings);
  for (const k of HEADING_KEYS) if (has(`head:${k}`)) site.headings[k] = oneLineText(f[`head:${k}`], TEXT_MAX.head);
  if (has("drink_note")) site.drink_note = f.drink_note === true || f.drink_note === "1";
  const contact = ["phone", "address", "hours", "email"].filter(has);
  if (contact.length) {
    const r = applyDetails(site, { has: (k) => contact.includes(k), get: (k) => String(f[k] ?? ""), getAll: (k) => [String(f[k] ?? "")] });
    if (r.error) return oops(r.error);
  }
  const mine = { ...(site.texts[design.key] || {}) };
  for (const k of Object.keys(f)) {
    if (!k.startsWith("lit:")) continue;
    const def = k.slice(4);
    if (!LITERALS.includes(def)) continue;
    const v = oneLineText(f[k], TEXT_MAX.lit);
    if (v && v !== def) mine[def] = v; else delete mine[def];
  }
  site.texts[design.key] = mine;
  const { site: _s, copy: _c, ...rest } = data;
  await storeDesigns(env, token, site, data.copy, { prospect: row.source === "prospect" || row.source === "rep", extra: { ...rest, text_changes: Number(data.text_changes || 0) + 1 } });
  return json({ ok: true, design: design.key });
}

function wrapDesign(html, css, token, index, { prospect = false, site = null, copy = null } = {}) {
  const d = DESIGNS[index];
  const next = DESIGNS[(index + 1) % DESIGNS.length];
  const mark = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><text x="130" y="90" text-anchor="middle" transform="rotate(-24 130 80)" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#071f2c" fill-opacity=".13">PREVIEW · NOT LIVE</text></svg>`);
  const bar = `<aside class="mm-gen" role="note" aria-label="Site generator">
  <p><strong>Design ${index + 1} of ${DESIGNS.length}: ${escapeHtml(d.label)}</strong><span> · ${escapeHtml(d.blurb)}. ${prospect ? `A private preview made for you by Menu-made, ends in ${PROSPECT_DAYS} days.` : `Free preview, ends in ${PREVIEW_HOURS / 24} days.`}${hasSamplePhotos(site) ? " Sample photos: add your own with Customize." : ""}</span></p>
  <a class="mm-gen-next" href="${escapeHtml(designUrl(token, next.key))}">Generate site</a>
  <button type="button" class="mm-gen-own" onclick="var d = document.getElementById('mm-own'); d.showModal ? d.showModal() : d.setAttribute('open', '')">Customize</button>
  <a class="mm-gen-pick" href="${escapeHtml(chooseUrl(token, d.key))}">Choose this site: ${sitePrice(site)}</a>
  ${ownPanel(token, d.key, site || {}, copy || {})}
</aside>
${photoPicker(token, d.key, site)}
${textEditor(token, d.key, site, copy)}`;
  const style = `<style>${css}
  body { padding-bottom: 170px; }
  body::after { content: ""; position: fixed; inset: 0; z-index: 40; pointer-events: none; background-image: url("data:image/svg+xml,${mark}"); }
  .mm-gen { position: fixed; left: 0; right: 0; bottom: 0; z-index: 41; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 14px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: #071f2c; color: #e8f6f7; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 -4px 18px rgba(0,0,0,.25); }
  .mm-gen p { margin: 0; max-width: 520px; } .mm-gen a, .mm-gen-own { flex: none; padding: 12px 18px; border: 0; border-radius: 8px; font: 700 15px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-decoration: none; cursor: pointer; }
  .mm-gen-next, .mm-gen-own { background: #ffffff1f; color: #fff; box-shadow: inset 0 0 0 2px #ffffff66; } .mm-gen-pick { background: #00a7b5; color: #fff; }
  .mm-own { width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 48px); margin: auto; padding: 0; border: 0; border-radius: 14px; background: #071f2c; color: #e8f6f7; box-shadow: 0 24px 60px rgba(0,0,0,.45); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  .mm-own::backdrop { background: rgba(4,16,24,.62); } .mm-own[open]:not(:modal) { position: fixed; inset: 0; z-index: 50; }
  .mm-own-box { padding: 18px 20px 20px; } .mm-own-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
  .mm-own h2 { margin: 0; font: 700 20px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; } .mm-own .mm-own-x { padding: 2px 10px; background: none; color: #e8f6f7; font-size: 26px; line-height: 1; }
  .mm-own form { display: grid; gap: 12px; } .mm-own { overflow: auto; overscroll-behavior: contain; }
  .mm-own-group { display: grid; gap: 10px; border-top: 1px solid #ffffff26; padding-top: 10px; } .mm-own-group > summary { cursor: pointer; font-weight: 700; color: #9eeef3; padding: 4px 0; } .mm-own-group[open] { gap: 12px; }
  .mm-own-group:not([open]) > :not(summary) { display: none; } .mm-own-group label { margin-top: 10px; }
  .mm-own input:not([type]), .mm-own input[type=tel], .mm-own input[type=email], .mm-own input[type=url], .mm-own textarea, .mm-own select { width: 100%; font: 15px/1.4 system-ui, sans-serif; padding: 10px 12px; border: 1px solid #ffffff4d; border-radius: 8px; background: #0d2a38; color: #e8f6f7; font-weight: 400; } .mm-own textarea { resize: vertical; } .mm-own-busy { display: grid; justify-items: center; gap: 10px; padding: 28px 8px 12px; text-align: center; } .mm-own-busy[hidden], .mm-own form[hidden] { display: none; } .mm-own-box.busy .mm-own-x { display: none; }
  .mm-spin { width: 52px; height: 52px; border: 5px solid #ffffff2e; border-top-color: #00a7b5; border-radius: 50%; animation: mm-spin .9s linear infinite; } @keyframes mm-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .mm-spin { animation: mm-spin 2.4s linear infinite !important; } }
  .mm-own label { display: grid; gap: 4px; font-weight: 600; } .mm-own small { font-weight: 400; opacity: .8; } .mm-own input[type=file] { color: #e8f6f7; max-width: 100%; } .mm-own input[type=file]::file-selector-button { margin-right: 12px; padding: 10px 18px; border: 0; border-radius: 8px; background: #00a7b5; color: #fff; font: 700 15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; } .mm-own input[type=file]::file-selector-button:hover { background: #00bccb; }
  .mm-own .mm-own-color, .mm-own .mm-own-check { display: flex; align-items: center; gap: 10px; } .mm-own input[type=color] { width: 52px; height: 36px; border: 0; padding: 0; background: none; }
  .mm-own p { margin: 0; } .mm-own button { padding: 12px 18px; border: 0; border-radius: 8px; background: #00a7b5; color: #fff; font: 700 15px system-ui, sans-serif; cursor: pointer; }
  .mm-spot-btn { position: absolute; z-index: 39; display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: 0; border-radius: 999px; background: #071f2ce6; color: #fff; font: 700 13px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 2px 10px rgba(0,0,0,.35); cursor: pointer; } .mm-spot-btn svg { width: 16px; height: 16px; }
  .mm-pick { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 48px); margin: auto; padding: 18px 20px 20px; border: 0; border-radius: 14px; background: #071f2c; color: #e8f6f7; box-shadow: 0 24px 60px rgba(0,0,0,.45); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow: auto; }
  .mm-pick::backdrop { background: rgba(4,16,24,.62); } .mm-pick[open]:not(:modal) { position: fixed; inset: 0; z-index: 50; } .mm-pick h2 { margin: 0 0 4px; font: 700 20px/1.2 system-ui, sans-serif; color: #fff; text-shadow: none; letter-spacing: normal; text-transform: none; text-align: left; } .mm-pick p { margin: 0 0 12px; opacity: .85; }
  .mm-pick-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; } .mm-pick-x { padding: 2px 10px; border: 0; background: none; color: #e8f6f7; font-size: 26px; line-height: 1; cursor: pointer; }
  .mm-pick-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; } .mm-pick-grid button { position: relative; padding: 0; border: 3px solid transparent; border-radius: 10px; overflow: hidden; background: #0d2a38; color: #e8f6f7; aspect-ratio: 4/3; cursor: pointer; font: 600 14px system-ui, sans-serif; }
  .mm-pick-grid button img { width: 100%; height: 100%; object-fit: cover; display: block; } .mm-pick-grid button[aria-pressed=true] { border-color: #00a7b5; } .mm-pick-grid button[aria-pressed=true]::after { content: "In use"; position: absolute; left: 6px; top: 6px; padding: 3px 8px; border-radius: 999px; background: #00a7b5; color: #fff; font: 700 12px system-ui, sans-serif; }
  .mm-pick-cell { position: relative; display: grid; } .mm-pick-cell > button:first-child { width: 100%; }
  .mm-pick-grid .mm-pick-rm { position: absolute; right: 6px; bottom: 6px; aspect-ratio: auto; padding: 5px 9px; border: 0; border-radius: 999px; background: #071f2ce6; color: #fff; font: 700 12px/1.2 system-ui, sans-serif; cursor: pointer; } .mm-pick-grid .mm-pick-rm[data-sure] { background: #b3261e; }
  .mm-pick-up { display: grid; place-content: center; gap: 4px; aspect-ratio: 4/3; padding: 10px; border: 2px dashed #00a7b5; border-radius: 10px; text-align: center; cursor: pointer; color: #e8f6f7; } .mm-pick-up input { position: absolute; width: 1px; height: 1px; opacity: 0; } .mm-pick-up span { font: 700 15px system-ui, sans-serif; } .mm-pick-up small { font-size: 12px; opacity: .8; } .mm-pick-up:focus-within { outline: 2px solid #00d6e6; outline-offset: 2px; }
  .mm-pick-busy { display: grid; justify-items: center; gap: 10px; padding: 24px 8px 8px; text-align: center; } .mm-pick-busy[hidden], .mm-pick-grid[hidden] { display: none; } .mm-pick-err { color: #ffb4a8; margin-top: 10px; }
  .mm-txt-form { display: grid; gap: 14px; margin-top: 10px; } .mm-txt-form[hidden] { display: none; } .mm-txt-form label { display: grid; gap: 6px; font-weight: 700; } .mm-txt-form label small { font-weight: 400; opacity: .8; }
  .mm-txt-form input:not([type=checkbox]), .mm-txt-form textarea { width: 100%; box-sizing: border-box; font: 16px/1.4 system-ui, sans-serif; padding: 10px 12px; border: 1px solid #ffffff4d; border-radius: 8px; background: #0d2a38; color: #e8f6f7; } .mm-txt-form textarea { resize: vertical; }
  .mm-txt-form .mm-own-check { display: flex; gap: 8px; align-items: center; font-weight: 400; } .mm-txt-form button[type=submit] { padding: 12px 18px; border: 0; border-radius: 8px; background: #00a7b5; color: #fff; font: 700 15px/1.2 system-ui, sans-serif; cursor: pointer; }
  @media (max-width: 600px) { .mm-spot-btn { padding: 7px 10px; font-size: 12px; } .mm-pick-grid { grid-template-columns: repeat(2, 1fr); } }
  @media (max-width: 600px) { .mm-gen p span { display: none; } .mm-gen a, .mm-gen-own { padding: 10px 13px; font-size: 14px; } }
  @media print { body > * { display: none !important; } body::before { content: "This is a preview from menu-made.com and can't be printed."; display: block; padding: 40px; font: 18px system-ui, sans-serif; } }
</style>`;
  return html.replace('<link rel="stylesheet" href="styles.css">', () => `<meta name="robots" content="noindex,nofollow">${style}`).replace(/<body([^>]*)>/, (match, attrs) => `<body${attrs}>\n${bar}`);
}

// Copy for when the AI copy fails its checks twice: plain, factual, nothing claimed.
function fallbackCopy(site, place) {
  const where = place ? ` in ${place}` : "";
  const what = site.kind === "services" ? site.business_type || "local business" : "food and drink business";
  const offer = site.kind === "services" ? `${(site.offer_label || "services").toLowerCase()}, ` : "menu, ";
  return {
    tagline: `${site.kind === "services" ? "Welcome to " + site.name : "Food and drink"}${where}`.slice(0, 80),
    intro: `Welcome to ${site.name}. Find our ${site.offerings ? offer : ""}hours and directions here, and call us with any questions.`,
    about: [`${site.name} is a ${what}${where}.`, ...(site.about && site.about.length < 600 && !site.about.startsWith(site.name) ? [site.about] : [])],
    meta_description: `${site.name}${where}: ${site.offerings ? offer : ""}opening hours, address and phone number.`.slice(0, 160),
    meta_about: `About ${site.name}, a ${what}${where}.`.slice(0, 160)
  };
}

// Their logo, photos, color and links from their current website (site-look.js), stored beside the preview the way
// Customize stores an upload, so the designs open looking like their place; Customize can still change any of it.
async function applyLook(env, token, site, look) {
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
  const put = (name, img) => env.ASSETS.put(`website-previews/${token}/img/${name}.${ext[img.type]}`, img.bytes, { httpMetadata: { contentType: img.type } });
  if (look.logo && ext[look.logo.type]) {
    await put("logo", look.logo);
    site.logo = { path: `img/logo.${ext[look.logo.type]}`, ...(look.logo.type === "image/jpeg" ? { info: { t: 0, l: null, c: null, b: 1 } } : {}) };
  }
  const photos = (look.photos || []).filter((p) => ext[p.type]).slice(0, MAX_PHOTOS);
  for (const [i, p] of photos.entries()) await put(`photo-${i + 1}`, p);
  if (photos.length) site.photos = photos.map((p, i) => ({ path: `img/photo-${i + 1}.${ext[p.type]}`, alt: `Photo ${i + 1} of ${site.name}` }));
  if (look.brand && hexOk(look.brand)) site.brand = look.brand;
  for (const [name] of SOCIAL_FIELDS) if (look.links?.[name]) site[name] = look.links[name];
  if (look.events?.found) { site.events = true; if (look.events.url) site.events_url = look.events.url; }
  if (look.links?.order_url && site.kind !== "services") { site.order_url = look.links.order_url; site.order_label = ORDER_LABELS.includes(look.links.order_label) ? look.links.order_label : ORDER_LABELS[0]; }
}

// Builds and stores the pages. Facts: { kind, about, offerings, phone, address, hours, city, cuisine }.
async function buildAndStore(env, token, business, facts, { scope, prospect = false, deps = {} }) {
  const place = facts.city || "";
  const kindWords = facts.cuisine ? `${facts.cuisine} ${facts.kind === "services" ? "business" : "spot"}` : "";
  const site = {
    name: business, kind: facts.kind === "services" ? "services" : "restaurant",
    ...(facts.kind === "services" ? { offer_label: facts.offer_label || "", business_type: facts.business_type || "" } : {}),
    about: facts.about || `${business}${kindWords ? ` is a ${kindWords}` : facts.business_type ? ` is a ${facts.business_type}` : " is a local business"}${place ? ` in ${place}` : ""}.`,
    offerings: facts.offerings || "", phone: facts.phone || "", address: facts.address || "", hours: facts.hours || "",
    email: "", style: facts.style || "modern", brand: "", facebook: "", instagram: "", photos: [], logo: null
  };
  if (facts.look) await applyLook(env, token, site, facts.look);
  let copy = null;
  const written = await writeCopy(env, site, { scope }, deps.generate).catch(() => null);
  if (written && !written.problems?.length) copy = written.copy;
  if (!copy) copy = fallbackCopy(site, place);
  const pages = buildSite(site, copy);
  for (const [file, html] of Object.entries(pages)) {
    await env.ASSETS.put(`website-previews/${token}/${file}`, wrapPage(html, token, { prospect }), { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  }
  // No photos given: free-licence mood photos that suit the menu, marked sample (owner, Nov 6, 2026).
  if (!site.photos.length) site.photos = await addMoodPhotos(env, token, site, { cuisine: facts.cuisine, fetcher: deps.moodFetch });
  await storeDesigns(env, token, site, copy, { prospect });
  return { pages: Object.keys(pages).length, site };
}

// The generator's designs, and what they were built from (the paid site is rebuilt from this after checkout).
async function storeDesigns(env, token, site, copy, { prospect = false, extra = {} } = {}) {
  for (const [i, design] of DESIGNS.entries()) {
    const files = buildDesignSite(site, copy, design.key, { spotMarks: true });
    for (const [file, html] of Object.entries(files)) {
      if (!file.endsWith(".html")) continue;
      await env.ASSETS.put(`website-previews/${token}/d/${design.key}/${file}`, wrapDesign(html, files["styles.css"], token, i, { prospect, site, copy }), { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    }
  }
  await env.ASSETS.put(`website-previews/${token}/data.json`, JSON.stringify({ ...extra, site, copy }), { httpMetadata: { contentType: "application/json" } });
}

// The connection, hashed (no upload row to carry it when there's no menu file), for the per-network daily limit.
async function networkHash(request, env) {
  const salt = env.BOOKING_RATE_SALT || env.PRODUCTION_RUNNER_SECRET || env.RESEND_API_KEY || "";
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:site:${ip}`));
  return [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

const factsJson = (site) => JSON.stringify({ kind: site.kind, about: site.about, offerings: site.offerings, phone: site.phone, address: site.address, hours: site.hours });

async function handleWebsitePreviewCreate(request, env, { now = Date.now(), deps = {} } = {}) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } });
  if (!env.DB || !env.ASSETS) return json({ ok: false, error: "Previews aren't available right now. Please try again later." }, 503);
  if (await pausedForSale(env, ["SITE_FILES"]).catch(() => null)) return json({ ok: false, error: "The site generator is paused right now. Please try again later." }, 409);
  const body = await request.json().catch(() => null);
  // No menu (owner, Dec 2, 2026): a bar or venue that serves no food (catering, buyouts) gets its site from its own
  // website instead, with private events where the menu would be (templates/index.js noMenuEvents).
  // General mode is rep mode only for now (owner, Dec 5, 2026): built from their website, never from a menu.
  const general = body?.kind === "services" && await isRep(env, body?.rep);
  const noMenu = body?.no_menu === true || general;
  const requestId = noMenu ? "" : String(body?.request_id || "").toLowerCase();
  const email = oneLine(body?.email, 150).toLowerCase();
  const business = oneLine(body?.business, 150);
  if (noMenu && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !business || !oneLine(body?.website, 300))) {
    return json({ ok: false, error: general ? "Add the business name and its website." : "Add your business name, email and website." }, 400);
  }
  if (!noMenu && (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !business)) {
    return json({ ok: false, error: "Add your business name, email and menu file." }, 400);
  }
  let upload = null, doc = null;
  if (!noMenu) {
    upload = await env.DB.prepare(`SELECT id, payload, ip_hash, created_at FROM mm_booking_requests WHERE id = ?`).bind(requestId).first();
    const data = parseJsonOrNull(upload?.payload);
    doc = data?.document;
    if (!upload || data?.purpose !== "checkout" || String(data.email || "").toLowerCase() !== email || !doc?.storageKey) return json({ ok: false, error: "We couldn't find your menu file. Please choose it again." }, 404);
    if (Math.floor(now / 1000) - Number(upload.created_at || 0) > UPLOAD_MAX_AGE_SECONDS) return json({ ok: false, error: "That upload is too old. Please choose your menu file again." }, 410);
    if (!MENU_TYPES.has(String(doc.contentType || "").toLowerCase())) return json({ ok: false, error: "Previews work from a Word document (.docx), a PDF or a photo (PNG, JPEG or WebP) of your menu." }, 415);
  }
  const ipHash = noMenu ? await networkHash(request, env) : upload.ip_hash || "";

  const t = new Date(now).toISOString();
  const dayAgo = new Date(now - 86400000).toISOString();
  const rep = await isRep(env, body?.rep);
  // Test mode needs the owner pass (Nov 13, 2026), not just the browser flag.
  const sandbox = !rep && body?.sandbox === true && await sandboxPass(env, body?.sandbox_token);
  if (rep) {
    if (await count(env, `SELECT COUNT(*) AS n FROM website_previews WHERE source = 'rep' AND created_at > ?`, dayAgo) >= REP_PER_DAY) return json({ ok: false, error: `Rep mode has made ${REP_PER_DAY} website previews today, its daily limit.` }, 429);
  } else if (sandbox) {
    if (await count(env, `SELECT COUNT(*) AS n FROM website_previews WHERE campaign = 'sandbox' AND created_at > ?`, dayAgo) >= SANDBOX_PER_DAY) return json({ ok: false, error: `Test mode has made ${SANDBOX_PER_DAY} website previews today, its daily limit.` }, 429);
  } else {
    const existing = await env.DB.prepare(`SELECT token, status, expires_at FROM website_previews WHERE email = ? AND source = 'public' AND created_at > ? ORDER BY created_at DESC LIMIT 1`)
      .bind(email, new Date(now - EMAIL_DAYS * 86400000).toISOString()).first();
    if (existing?.status === "BUILDING") return json({ ok: false, error: "Your website preview is still being made. Give it a minute." }, 409);
    if (existing?.status === "READY" && existing.expires_at > t) return json({ ok: true, url: viewUrl(existing.token), token: existing.token, reused: true });
    if (existing?.status === "READY") return json({ ok: false, used: true, error: "You've already had a free website preview with this email. Open the link in our email to pick your design.", start: viewUrl(existing.token) }, 409);
    if (await count(env, `SELECT COUNT(*) AS n FROM website_previews WHERE ip_hash = ? AND created_at > ?`, ipHash, dayAgo) >= PER_NETWORK_DAY) return json({ ok: false, error: "This connection has made its free previews for today. Please try again tomorrow." }, 429);
    if (await count(env, `SELECT COUNT(*) AS n FROM website_previews WHERE source = 'public' AND COALESCE(campaign, '') <> 'sandbox' AND created_at > ?`, dayAgo) >= PER_DAY) return json({ ok: false, error: "We've made all of today's free website previews. Please try again tomorrow, or start your order now." }, 429);
  }
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "Previews aren't available right now. Please try again later." }, 503);

  const token = newToken();
  const tracking = body?.tracking && typeof body.tracking === "object" ? body.tracking : {};
  await env.DB.prepare(`INSERT INTO website_previews (token, source, request_id, email, business, ip_hash, campaign, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'BUILDING', ?, ?)`)
    .bind(token, rep ? "rep" : "public", requestId || null, email, business, ipHash, rep ? "rep" : sandbox ? "sandbox" : oneLine(tracking.campaign, 100) || null, t, hoursFromNow(rep ? PROSPECT_DAYS * 24 : PREVIEW_HOURS, now)).run();
  const started = Date.now();
  const scope = { entityType: "WEBSITE_PREVIEW", entityId: token };
  let built;
  try {
    let block = null;
    if (!noMenu) {
      const object = await env.ASSETS.get(doc.storageKey);
      if (!object) throw new Error("menu file is not stored");
      block = await menuFileBlock(new Uint8Array(await object.arrayBuffer()), String(doc.contentType).toLowerCase());
    }
    // Auto-fill: with a city, the public listing fills what was left blank, and its website is read when none was given.
    const city = oneLine(body?.city, 80);
    const needsListing = city && !(body?.phone && body?.address && body?.hours && body?.website);
    const listing = needsListing ? await lookupListing(business, city).catch(() => null) : null;
    const website = oneLine(body?.website, 300) || listing?.website || "";
    // Their own look from the same website (Nov 19, 2026): logo, photos, color and links, found while the menu is read.
    const [site, look, read] = await Promise.all([
      website ? factsFromWebsite(env, website, scope, deps, { general }).catch(() => null) : null,
      website ? (deps.siteLook || findSiteLook)(website, env, { fetcher: deps.fetcher || fetch }).catch(() => null) : null,
      // A link that led to a page with no menu items on it (Am Tikvah, Dec 5, 2026): with their website to build from,
      // the site is made without a menu, as for a place with no menu (Dec 2), instead of failing.
      block ? readMenuWithClaude(block, env).catch((error) => (website ? null : Promise.reject(error))) : null
    ]);
    const facts = {
      kind: general ? "services" : "restaurant", city, cuisine: general ? "" : listing?.cuisine || "",
      offer_label: site?.offer_label || "", business_type: site?.business_type || "",
      offerings: (read ? offeringsFromMenu(read.menu) : "") || site?.offerings || "",
      about: site?.about || "",
      phone: oneLine(body?.phone, 30) || site?.phone || listing?.phone || "",
      address: oneLine(body?.address, 160) || site?.address || listing?.address || "",
      hours: cleanText(body?.hours, 400) || site?.hours || listing?.hours || "",
      look
    };
    if (noMenu || !read ? !site && !facts.offerings && !facts.phone && !facts.address : !facts.offerings) throw new Error(noMenu || !read ? "nothing could be read from the website" : "no menu items could be read");
    built = await buildAndStore(env, token, business, facts, { scope, prospect: Boolean(rep), deps });
    await env.DB.prepare(`UPDATE website_previews SET status = 'READY', page_count = ?, facts_json = ? WHERE token = ?`).bind(built.pages, factsJson(built.site), token).run();
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    await env.DB.prepare(`UPDATE website_previews SET status = 'FAILED', error = ?, expires_at = ? WHERE token = ?`).bind(reason, t, token).run();
    return json({ ok: false, error: noMenu ? "We couldn't read that website. Add your phone, address and hours below and try again, or start your order and we'll handle it." : "We couldn't read that menu file. Try a clearer PDF or photo, or start your order and we'll handle it." }, 422);
  }
  const url = viewUrl(token);
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`Website preview ${rep ? "(rep) " : ""}made in ${seconds}s, ${built.pages} pages`);
  await sendTransactionalEmail(env, {
    to: email,
    subject: "Your free website preview",
    html: brandedEmailHtml({
      preheader: "See your business as a phone-friendly website.",
      eyebrow: "YOUR WEBSITE",
      heading: `Here's ${business} as a website`,
      paragraphs: [
        `Open it on your phone: <a href="${escapeHtml(url)}">see your website preview</a>. It's only a preview and ends in ${rep ? PROSPECT_DAYS : PREVIEW_HOURS / 24} days.`,
        `Tap <strong>Generate site</strong> to see it in the next of ${DESIGNS.length} designs. When one feels right, tap <strong>Choose this site</strong>: ${SITE_FILES_PRICE} for the whole site as files you own, or add Website Care and we host it for you.`
      ]
    }),
    text: `Your website preview: ${url}\nIt ends in ${rep ? PROSPECT_DAYS : PREVIEW_HOURS / 24} days.\nTap Generate site to see the next of ${DESIGNS.length} designs, then Choose this site (${SITE_FILES_PRICE}) on the one you want.`,
    idempotencyKey: `website-preview/${token}`, purpose: "WEBSITE_PREVIEW", templateKey: "website_preview_v1"
  }).catch((error) => console.error("Website preview email failed:", error instanceof Error ? error.message : String(error)));
  return json({ ok: true, url, token, seconds, pages: built.pages, ...(rep ? { start: url } : {}) });
}

async function plainGone(status, title, body) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#edf3f5;color:#26434f;"><main style="max-width:560px;margin:48px auto;padding:28px;background:#fff;border:1px solid #dce8ec;">
<h1 style="margin:0 0 12px;font-size:22px;color:#071f2c;">${escapeHtml(title)}</h1><p>${body}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

async function handleWebsitePreviewView(request, env, token, page, { now = Date.now() } = {}) {
  const gone = () => plainGone(410, "This preview has ended", `To get your business a website, see the <a href="${escapeHtml(`${SITE}/website-design.html`)}">Website Package</a>.`);
  if (!/^[a-f0-9]{36}$/.test(token) || !PAGE.test(page) || !env.DB || !env.ASSETS) return gone();
  const row = await env.DB.prepare(`SELECT token, source, prospect_id, status, expires_at, open_count FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return gone();
  const agent = request.headers.get("User-Agent") || "";
  // Only a design's home page counts as an open (not its menu, about and contact pages); prospect and rep previews
  // (shown by the owner on visits) have no cap.
  const counted = request.method === "GET" && agent && !SCANNER.test(agent) && (page === "index.html" || /^d\/[a-z]+\/index\.html$/.test(page));
  // A preview first built with one design (before Nov 6, 2026) and rebuilt since: its emailed link opens the generator.
  if (row.source === "prospect" && !page.startsWith("d/")) {
    const base = page.replace(/\.html$/, "");
    const target = `d/${DESIGNS[0].key}/${["index", "menu", "about", "contact"].includes(base) ? base : "index"}.html`;
    if (await env.ASSETS.head?.(`website-previews/${token}/${target}`) ?? await env.ASSETS.get(`website-previews/${token}/${target}`)) {
      return new Response(null, { status: 302, headers: { Location: `${SITE}/api/website-preview/view/${token}/${target}`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
    }
  }
  const object = await env.ASSETS.get(`website-previews/${token}/${page}`);
  if (!object) return gone();
  if (counted) {
    const t = new Date(now).toISOString();
    await env.DB.prepare(`UPDATE website_previews SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?) WHERE token = ?`).bind(t, token).run();
    if (row.source === "prospect") await env.DB.prepare(`UPDATE prospect_demos SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?), last_opened_at = ? WHERE token = ?`).bind(t, t, token).run();
  }
  return new Response(request.method === "HEAD" ? null : customizeAware(frameAware(await object.text())), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
}

// The Menu-made app's site generator screen (app-shell/www/hybrid.js): the designs, the three buttons and what
// Customize holds now, so the app draws its own controls and form. GET /api/website-preview/state/<token>.
async function handleWebsitePreviewState(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  const gone = () => json({ ok: false, ended: true, error: `This preview has ended. Free previews last ${PREVIEW_HOURS / 24} days.` }, 410);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return gone();
  const row = await env.DB.prepare(`SELECT source, status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return gone();
  const data = parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${token}/data.json`))?.text());
  if (!data?.site || !data?.copy) return gone();
  const site = data.site, copy = data.copy;
  const brand = hexOk(site.brand) ? String(site.brand).toLowerCase() : "";
  const photos = ownPhotoCount(site);
  const text = (name, label, value, extra = {}) => ({ name, type: "text", label, value: value || "", ...extra });
  return json({
    ok: true, kind: "site", business: site.name || "", ends_at: row.expires_at, design: DESIGNS[0].key,
    designs: DESIGNS.map((d) => ({ key: d.key, label: d.label, blurb: d.blurb, url: designUrl(token, d.key), choose_url: chooseUrl(token, d.key) })),
    next_label: "Generate site", choose_label: `Choose this site: ${sitePrice(site)}`,
    note: `${["prospect", "rep"].includes(row.source) ? `A private preview made for you by Menu-made, ends in ${PROSPECT_DAYS} days.` : `Free preview: ends in ${PREVIEW_HOURS / 24} days.`}${hasSamplePhotos(site) ? " The photos are samples until you add yours." : ""}`,
    customize: {
      url: `${SITE}/api/website-preview/customize/${token}`, title: "Customize your site", submit: `Update all ${DESIGNS.length} designs`,
      busy: `Updating all ${DESIGNS.length} designs. This can take up to a minute; keep the app open.`, left: Math.max(0, MAX_CUSTOMIZE - Number(data.customized || 0)),
      fields: [
        { group: "Logo and name" },
        { name: "logo", type: "file", label: "Logo", hint: site.logo ? "A new logo replaces the one in use. PNG, JPG or WebP" : "PNG, JPG or WebP", accept: "image/png,image/jpeg,image/webp", measure: true, max_bytes: MAX_OWN_IMAGE, ...(site.logo ? { current: `${designUrl(token, DESIGNS[0].key).replace(/[^/]*$/, "")}${site.logo.path}?v=${Number(data.customized || 0)}`, remove: "remove_logo" } : {}) },
        { name: "logo_bg", type: "select", label: "Logo background", hint: "Automatic picks one per design so the logo stands out", value: site.logo_bg || "auto", options: LOGO_MODES.map((m) => [m, { auto: "Automatic", none: "None", light: "Light badge", dark: "Dark badge", accent: "Brand color badge" }[m] || m]) },
        { name: "hide_name", type: "checkbox", label: "Hide the business name (my logo shows it)", value: site.hide_name === true, off: "0" },
        { group: "Photos and color" },
        { name: "photos", type: "file", label: "Photos", hint: `${photos ? `${photos} in use; new ones go first and the others stay. ` : ""}Up to ${MAX_PHOTOS}, 5 MB each`, accept: "image/png,image/jpeg,image/webp", multiple: true, max_files: MAX_PHOTOS },
        { name: "brand", type: "color", label: "Brand color", value: brand || "#00a7b5" },
        { name: "use_brand", type: "checkbox", label: "Use this color", value: Boolean(brand) },
        { group: "Motto and About" },
        text("motto", "Motto", site.motto || copy.tagline, { hint: "The line under your name", max: 80 }),
        { name: "about", type: "textarea", label: "About your business", hint: "Blank line between paragraphs", max: 1500, value: aboutText(site, copy) },
        { group: "Contact details" },
        text("phone", "Phone", site.phone, { input: "tel", max: 30 }),
        text("email", "Email", site.email, { input: "email", hint: "Shown on your Contact page", max: 150 }),
        text("address", "Address", site.address, { max: 150 }),
        { name: "hours", type: "textarea", label: "Hours", hint: "One line per day or group, like Mon-Fri: 8am-3pm", max: 400, value: site.hours || "" },
        { group: "Social and order links" },
        ...SOCIAL_FIELDS.map(([name, label]) => text(name, label, site[name], { input: "url", hint: name === "instagram" || name === "tiktok" ? "Link or @name" : "Link", max: 300 })),
        text("order_url", site.kind === "services" ? "Main button link" : "Order or booking link", site.order_url, { input: "url", hint: site.kind === "services" ? "Booking, donation or sign-up page" : "DoorDash, Toast, OpenTable…", max: 300 }),
        { name: "order_label", type: "select", label: "Button says", value: site.order_label || labelsFor(site)[0], options: labelsFor(site).map((l) => [l, l]) },
        { group: "Private events" },
        { name: "events", type: "checkbox", label: "We host private events (shows an events section and button in every design)", value: eventsOn(site), off: "0" },
        text("events_url", "Event booking link", site.events_url, { input: "url", hint: "Optional: PerfectVenue, Tripleseat… Blank sends guests to your Contact page", max: 300 })
      ]
    }
  });
}

// Their new photos, read and checked from form files: [{ bytes, type }] or { error }.
async function readPhotoFiles(form, field = "photos") {
  const list = form.getAll(field).filter((f) => f && typeof f === "object" && typeof f.arrayBuffer === "function" && f.size > 0);
  if (list.length > MAX_PHOTOS) return { error: `Choose up to ${MAX_PHOTOS} photos.` };
  const out = [];
  for (const file of list) {
    if (file.size > MAX_OWN_IMAGE) return { error: `${file.name || "An image"} is over 5 MB.` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type) return { error: `${file.name || "A file"} isn't a PNG, JPG or WebP image.` };
    out.push({ bytes, type });
  }
  return out;
}
// New photos go first and the photos already in use stay after them, up to MAX_PHOTOS. Sample mood photos give way to
// real ones; new files take the free photo-N names, so none overwrites a photo that stays. Photo spots stay on photos
// that stay; a spot whose photo is dropped goes back to upload order. (Customize and the "Change photo" picker.)
async function addPhotos(env, token, site, photos) {
  const kept = (site.photos || []).filter((p) => !p.sample).slice(0, Math.max(0, MAX_PHOTOS - photos.length));
  const keptPaths = new Set(kept.map((p) => p.path));
  if (site.photo_spots) site.photo_spots = Object.fromEntries(Object.entries(site.photo_spots).filter(([, v]) => v === "none" || keptPaths.has(v)));
  const taken = new Set(kept.map((p) => Number((/photo-(\d+)\./.exec(p.path || "") || [])[1])).filter(Boolean));
  const free = [1, 2, 3, 4, 5, 6].filter((n) => !taken.has(n));
  const added = [];
  for (const [i, p] of photos.entries()) {
    await env.ASSETS.put(`website-previews/${token}/img/photo-${free[i]}.${p.type.ext}`, p.bytes, { httpMetadata: { contentType: p.type.mime } });
    added.push({ path: `img/photo-${free[i]}.${p.type.ext}` });
  }
  site.photos = [...added, ...kept].map((p, i) => ({ ...p, alt: `Photo ${i + 1} of ${site.name}` }));
}
// A photo taken out ("Change photo" picker): it leaves every spot it was in, which go back to upload order.
function removePhoto(site, path) {
  site.photos = (site.photos || []).filter((p) => p.path !== path).map((p, i) => ({ ...p, alt: `Photo ${i + 1} of ${site.name}` }));
  if (site.photo_spots) site.photo_spots = Object.fromEntries(Object.entries(site.photo_spots).filter(([, v]) => v !== path));
}

// The same choices for the live view: set on `site` with stand-in picture addresses, nothing stored.
function applyDraftLook(site, form) {
  const type = String(form.get("logo_new") || "");
  if (IMG_EXT[type]) site.logo = { path: `img/${DRAFT_LOGO}.${IMG_EXT[type]}`, ...((info) => (info ? { info } : {}))(parseLogoInfo(form.get("logo_info")) || (type === "image/jpeg" ? { t: 0, l: null, c: null, b: 1 } : null)) };
  else if (form.get("remove_logo") === "1") delete site.logo;
  if (LOGO_MODES.includes(String(form.get("logo_bg") || ""))) site.logo_bg = String(form.get("logo_bg"));
  if (form.has("hide_name")) site.hide_name = form.getAll("hide_name").includes("1");
  const fresh = Math.max(0, Math.min(MAX_PHOTOS, Math.floor(Number(form.get("photos_new")) || 0)));
  if (fresh) {
    const kept = (site.photos || []).filter((p) => !p.sample).slice(0, MAX_PHOTOS - fresh), paths = new Set(kept.map((p) => p.path));
    if (site.photo_spots) site.photo_spots = Object.fromEntries(Object.entries(site.photo_spots).filter(([, v]) => v === "none" || paths.has(v)));
    site.photos = [...Array.from({ length: fresh }, (_, i) => ({ path: `img/${DRAFT_PHOTO}-${i + 1}.jpg` })), ...kept].map((p, i) => ({ ...p, alt: `Photo ${i + 1} of ${site.name}` }));
  }
  const brand = String(form.get("brand") || "").trim().toLowerCase();
  site.brand = form.get("use_brand") === "1" && hexOk(brand) ? brand : "";
}

// The logo, photos and color from a "Customize" form, stored beside the preview and set on `site` (in place).
// Also used after payment (site-files/own.js), when the buyer adds them from the link in the delivery email.
async function applyOwnForm(env, token, site, form) {
  const details = applyDetails(site, form);   // text first: a bad link stops the update before any file is stored
  if (details.error) return details;
  const files = (name) => form.getAll(name).filter((f) => f && typeof f === "object" && typeof f.arrayBuffer === "function" && f.size > 0);
  const read = async (file) => {
    if (file.size > MAX_OWN_IMAGE) return { error: `${file.name || "An image"} is over 5 MB.` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffImage(bytes);
    return type ? { bytes, type } : { error: `${file.name || "A file"} isn't a PNG, JPG or WebP image.` };
  };
  const logoFile = files("logo")[0];
  const logo = logoFile ? await read(logoFile) : null;
  if (logo?.error) return { error: logo.error, field: "logo" };
  const photos = await readPhotoFiles(form);
  if (photos.error) return { error: photos.error, field: "photos" };
  const put = (name, img) => env.ASSETS.put(`website-previews/${token}/img/${name}.${img.type.ext}`, img.bytes, { httpMetadata: { contentType: img.type.mime } });
  if (logo) {
    await put("logo", logo);
    // The browser's measurement of the logo (Customize; none on the after-purchase page): a JPEG is a solid box.
    const info = parseLogoInfo(form.get("logo_info")) || (logo.type.mime === "image/jpeg" ? { t: 0, l: null, c: null, b: 1 } : null);
    site.logo = { path: `img/logo.${logo.type.ext}`, ...(info ? { info } : {}) };
  } else if (form.get("remove_logo") === "1") delete site.logo;
  if (LOGO_MODES.includes(String(form.get("logo_bg") || ""))) site.logo_bg = String(form.get("logo_bg"));
  if (form.has("hide_name")) site.hide_name = form.getAll("hide_name").includes("1");
  // New photos go first and the photos already in use stay after them (owner, Dec 2, 2026: "if a prospective client
  // adds a photo then the other images that were taken from their current website should still be included"), up to
  // MAX_PHOTOS. Sample mood photos give way to real ones. New files take the free photo-N names, so none overwrites a
  // photo that stays.
  if (photos.length) await addPhotos(env, token, site, photos);
  const brand = String(form.get("brand") || "").trim().toLowerCase();
  if (form.get("use_brand") === "1" && hexOk(brand)) site.brand = brand;
  else if (form.get("use_brand") !== "1") site.brand = "";
  return { site };
}

// "Customize": POST multipart { design, logo?, logo_info?, logo_bg?, hide_name?, photos?[], brand?, use_brand? } -> stores the images beside the
// preview, rebuilds every design from the stored copy (no AI call) and returns to the design the buyer was on.
// New photos go in front of the ones in use (up to MAX_PHOTOS); no new files keeps what was there. The paid site is built from the same data.json.
async function handleWebsitePreviewCustomize(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  // ?draft=1&page=<file>: the Customize panel's live view (owner, Dec 27, 2026). The page on screen is drawn with the
  // form's values and sent back; nothing is stored or counted. New pictures are stand-in addresses the page fills in.
  const ask = new URL(request.url).searchParams, draft = ask.get("draft") === "1";
  const app = draft || wantsJson(request);   // the panel and the app read the answer; the plain web form follows the redirect
  const gone = () => app ? json({ ok: false, ended: true, error: "This preview has ended." }, 410) : plainGone(410, "This preview has ended", `<a href="${escapeHtml(`${SITE}/website-design.html#try-free`)}">Start a new one</a>.`);
  const oops = (text, field = "") => app ? json({ ok: false, error: text, ...(field ? { field } : {}) }, 400) : plainGone(400, "That didn't work", `${escapeHtml(text)} <a href="javascript:history.back()">Go back</a> and try again.`);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return gone();
  const row = await env.DB.prepare(`SELECT token, source, status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return gone();
  const data = parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${token}/data.json`))?.text());
  if (!data?.site || !data?.copy) return gone();
  if (!draft && Number(data.customized || 0) >= MAX_CUSTOMIZE) return oops("This preview has been updated as many times as a free preview allows.");
  const form = await request.formData().catch(() => null);
  if (!form) return oops("We couldn't read the upload.");
  const design = DESIGNS.find((d) => d.key === form.get("design")) || DESIGNS[0];
  const site = { ...data.site };
  if (draft) {
    // A field that isn't right yet (half a link) is left out of the picture; Update still reports it.
    for (let tries = 0; tries < 8; tries++) { const r = applyDetails(site, form); if (!r.error || !r.field) break; form.delete(r.field); }
    applyDraftLook(site, form);
    const files = buildDesignSite(site, data.copy, design.key, { spotMarks: true }), file = files[ask.get("page")] && /\.html$/.test(ask.get("page")) ? ask.get("page") : "index.html";
    return json({ ok: true, html: draftPage(wrapDesign(files[file], files["styles.css"], token, DESIGNS.indexOf(design), { site: { name: site.name }, copy: {} })) });
  }
  const applied = await applyOwnForm(env, token, site, form);
  if (applied.error) return oops(applied.error, applied.field);
  await storeDesigns(env, token, site, data.copy, { prospect: row.source === "prospect" || row.source === "rep", extra: { customized: Number(data.customized || 0) + 1 } });
  if (app) return json({ ok: true, design: design.key, url: designUrl(token, design.key) });
  return new Response(null, { status: 303, headers: { Location: designUrl(token, design.key), "Cache-Control": "no-store" } });
}

// Full site (full-site.js; rep mode Dec 5, every visitor's own preview Dec 8, 2026): POST JSON { rep?, website } -> one step at a time. Answers
// { ok, stage: "planned" | "reading" | "finished", total, done, failed, pages: [titles done] }.
async function handleWebsitePreviewFullSite(request, env, token, { deps = {} } = {}) {
  if (request.method === "OPTIONS") return preflight();
  const oops = (error, status = 400) => json({ ok: false, error }, status);
  const body = await request.json().catch(() => null);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return oops("This preview has ended.", 410);
  const row = await env.DB.prepare(`SELECT source, status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  // A visitor's own preview (its private token is the key) or a rep's; each preview is planned once (data.full), so a
  // visitor's AI cost stays within the daily free-preview limit times MAX_PAGES pages.
  if (!row || !["rep", "public"].includes(row.source) || row.status !== "READY" || row.expires_at <= new Date().toISOString()) return oops("This preview has ended.", 410);
  if (row.source === "rep" && !await isRep(env, body?.rep)) return oops("Full sites for this preview are made in rep mode.", 403);
  const key = `website-previews/${token}/data.json`;
  const data = parseJsonOrNull(await (await env.ASSETS.get(key))?.text());
  if (!data?.site || !data?.copy) return oops("This preview has ended.", 410);
  const scope = { entityType: "WEBSITE_PREVIEW", entityId: token };
  const save = () => env.ASSETS.put(key, JSON.stringify(data), { httpMetadata: { contentType: "application/json" } });
  const report = (stage) => json({ ok: true, stage, total: data.full.pages.length, done: data.full.pages.filter((p) => p.state === "done").length, failed: data.full.pages.filter((p) => p.state === "failed").map((p) => p.title) });
  if (!data.full) {
    let website;
    try { website = checkWebsite(body?.website); } catch { return oops("Add their website to build the full site from."); }
    try { data.full = await planSite(env, website, scope, deps); } catch (error) { return oops(error instanceof Error ? error.message : "Their website's pages couldn't be read."); }
    await save();
    return report("planned");
  }
  if (data.full.finished) return report("finished");
  const next = data.full.pages.filter((p) => p.state === "todo").slice(0, PAGES_PER_CALL);
  await Promise.all(next.map(async (p) => {
    try { p.content = await readOnePage(env, p, scope, deps); p.state = "done"; } catch (error) { p.state = "failed"; p.error = (error instanceof Error ? error.message : String(error)).slice(0, 120); }
  }));
  if (data.full.pages.some((p) => p.state === "todo")) { await save(); return report("reading"); }
  data.full.finished = true;
  const { site, copy, ...rest } = data;
  data.site = finishedSite(site, data.full);
  await storeDesigns(env, token, data.site, copy, { prospect: row.source === "rep", extra: { ...rest, full: data.full } });
  return report("finished");
}
// Their website's address, made https and checked like any link (no local or private addresses).
function checkWebsite(raw) {
  const v = String(raw || "").trim();
  const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  if (!/^https?:$/.test(url.protocol) || !/\./.test(url.hostname) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(url.hostname)) throw new Error("bad website");
  return url.toString();
}

// "Change photo": POST JSON { design, spot, photo: <path> | "none" } -> puts that photo in that spot in every design
// (the photo that was there moves to the spot the chosen one left); JSON { design, action: "remove", photo } takes a
// photo out; multipart { design, photos[] } adds photos (new ones first). Rebuilds the designs and answers { ok }.
async function handleWebsitePreviewPhoto(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  const oops = (error, status = 400) => json({ ok: false, error }, status);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return oops("This preview has ended.", 410);
  const row = await env.DB.prepare(`SELECT source, status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return oops("This preview has ended.", 410);
  const data = parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${token}/data.json`))?.text());
  if (!data?.site || !data?.copy) return oops("This preview has ended.", 410);
  if (Number(data.spot_changes || 0) >= MAX_SPOT_CHANGES) return oops("This preview has had as many photo changes as a free preview allows.");
  const site = { ...data.site, photo_spots: { ...(data.site.photo_spots || {}) } };
  const paths = (site.photos || []).map((p) => p.path);
  let body;
  if (/multipart\/form-data/i.test(request.headers.get("content-type") || "")) {
    // Upload from the picker (owner, Dec 5, 2026: "an option to remove photos and upload images"): new photos go first.
    const form = await request.formData().catch(() => null);
    if (!form) return oops("Those photos didn't arrive. Try again.");
    const photos = await readPhotoFiles(form);
    if (photos.error) return oops(photos.error);
    if (!photos.length) return oops("Choose a photo to upload.");
    await addPhotos(env, token, site, photos);
    body = { design: form.get("design") };
  } else {
    body = await request.json().catch(() => null);
    const value = String(body?.photo || "");
    if (body?.action === "remove") {
      if (!paths.includes(value)) return oops("That photo isn't one of yours.");
      removePhoto(site, value);
    } else {
      const spot = String(body?.spot || "");
      if (!SPOTS.includes(spot)) return oops("That photo spot doesn't exist.");
      if (value === "none" ? !["menu", "about", "contact"].includes(spot) : !paths.includes(value)) return oops("That photo isn't one of yours.");
      site.photo_spots = movePhoto(site, spot, value);
    }
  }
  await storeDesigns(env, token, site, data.copy, { prospect: row.source === "prospect" || row.source === "rep", extra: { customized: Number(data.customized || 0), spot_changes: Number(data.spot_changes || 0) + 1 } });
  return json({ ok: true, design: (DESIGNS.find((d) => d.key === body?.design) || DESIGNS[0]).key });
}
// The new photo_spots after putting `value` in `spot`: any other spot showing that photo gets the one `spot` had.
function movePhoto(site, spot, value) {
  const now = spotPhotos(site);
  const next = { ...(site.photo_spots || {}), [spot]: value };
  const old = now[spot];
  if (value !== "none" && old) for (const s of SPOTS) if (s !== spot && now[s] === value) next[s] = old;
  return next;
}

// The logo and photos added with "Customize", served beside each design's pages (img/<name> from any page).
async function handleWebsitePreviewImage(env, token, file, { now = Date.now(), deps = {} } = {}) {
  const m = IMG.exec(file);
  if (!/^[a-f0-9]{36}$/.test(token) || !m || !env.DB || !env.ASSETS) return new Response("Not found", { status: 404 });
  const row = await env.DB.prepare(`SELECT status, expires_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return new Response("Not found", { status: 404 });
  const object = await env.ASSETS.get(`website-previews/${token}/img/${file}`);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = { "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
  // The logo is a paid item (owner, Dec 8, 2026): the preview only ever shows it small and stamped "PREVIEW"; the clean
  // file stays in R2 for the site they buy. Drawn once per logo (keyed by its etag) and kept beside it.
  // Always asked for again: a new logo keeps the same address, so a kept copy showed the old one for minutes.
  if (m[1] === "logo") {
    headers["Cache-Control"] = "private, no-cache";
    const key = `website-previews/${token}/img-wm/logo-v${STAMP_VERSION}-${String(object.etag || object.httpEtag || "x").replace(/[^a-z0-9]/gi, "")}.png`;
    const kept = await env.ASSETS.get(key);
    if (kept) return new Response(kept.body, { status: 200, headers: { ...headers, "Content-Type": "image/png" } });
    const marked = await (deps.watermark || watermarkLogo)(env, new Uint8Array(await object.arrayBuffer()), IMG_MIME[m[2]]);
    if (!marked) return new Response(LOGO_PLACEHOLDER, { status: 200, headers: { ...headers, "Cache-Control": "no-store", "Content-Type": "image/svg+xml" } });
    await env.ASSETS.put(key, marked, { httpMetadata: { contentType: "image/png" } });
    return new Response(marked, { status: 200, headers: { ...headers, "Content-Type": "image/png" } });
  }
  return new Response(object.body, { status: 200, headers: { ...headers, "Content-Type": IMG_MIME[m[2]] } });
}

async function handleWebsitePreviewHandoff(env, token, { now = Date.now() } = {}) {
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB) return json({ ok: false }, 404);
  const row = await env.DB.prepare(`SELECT email, business, status, created_at FROM website_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || Date.parse(row.created_at) < now - Math.max(HANDOFF_DAYS, PROSPECT_DAYS) * 86400000) return json({ ok: false }, 404);
  const data = env.ASSETS ? parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${token}/data.json`))?.text()) : null;
  return json({ ok: true, business: row.business, email: row.email || "", extra_pages: extraPageCount(data?.site), extra_page_cents: EXTRA_PAGE_CENTS });
}

// Prospect emails (owner, Nov 5, 2026): no-website businesses get a site built from their public listing (and their
// menu file if they have one); businesses whose site is poor on phones get their own site's content rebuilt for phones.
const SITE_GAPS = new Set(["no_website", "no_phone_layout", "no_tap_to_call", "site_down"]);
async function handleProspectSiteDemo(request, env, { fetcher = fetch, now = Date.now(), deps = {} } = {}) {
  const auth = await verifyRenderer(request, env, { audience: DRAFTS_AUDIENCE, workflow: DRAFTS_WORKFLOW, events: ["schedule", "workflow_dispatch"] });
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (!env.DB || !env.ASSETS) return json({ ok: false, error: "Storage is not available" }, 503);
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  const p = id ? await env.DB.prepare(`SELECT id, name, kind, cuisine, city, address, phone, website, email, status, gaps_json, menu_url, offer_code FROM prospects WHERE id = ?`).bind(id).first() : null;
  if (!p) return json({ ok: false, skip: "unknown prospect" }, 404);
  const gaps = JSON.parse(p.gaps_json || "[]");
  if (!["WEBSITE_PACKAGE", "CONVERSION_FIX"].includes(p.offer_code) || !gaps.some((g) => SITE_GAPS.has(g)) || !["NEW", "DRAFTED", "SENT"].includes(p.status)) {
    return json({ ok: false, skip: "not a website prospect" });
  }
  const t = new Date(now).toISOString();
  const existing = await env.DB.prepare(`SELECT token FROM prospect_demos WHERE prospect_id = ? AND kind = 'website' AND status = 'READY' AND expires_at > ? ORDER BY created_at DESC LIMIT 1`).bind(id, new Date(now + 7 * 86400000).toISOString()).first();
  if (existing) return json({ ok: true, url: viewUrl(existing.token), reused: true });
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "Reading is not configured" }, 503);
  const token = newToken();
  const scope = { entityType: "WEBSITE_PREVIEW", entityId: token };
  const expires = new Date(now + PROSPECT_DAYS * 86400000).toISOString();
  try {
    const site = p.website && !gaps.includes("site_down") ? await factsFromWebsite(env, p.website, scope, { ...deps, fetcher }).catch(() => null) : null;
    let offerings = site?.offerings || "";
    if (p.menu_url && (gaps.includes("menu_pdf") || gaps.includes("menu_image") || !offerings)) {
      const read = await readProspectMenu(p.menu_url, env, fetcher).catch(() => null);
      if (read?.menu) offerings = offeringsFromMenu(read.menu) || offerings;
    }
    const facts = { kind: "restaurant", cuisine: oneLine(p.cuisine, 40).replace(/[_;]/g, " "), city: p.city || "", about: site?.about || "", offerings,
      phone: site?.phone || p.phone || "", address: site?.address || p.address || "", hours: site?.hours || "" };
    // Their own logo and photos on it too (Nov 19, 2026), so the emailed preview looks like their place.
    if (site && p.website) facts.look = await (deps.siteLook || findSiteLook)(p.website, env, { fetcher }).catch(() => null);
    // A preview with nothing but a name would sell nothing: it needs the menu or at least phone or address.
    if (!facts.offerings && !facts.phone && !facts.address) throw new Error("not enough public details to build a preview");
    await env.DB.prepare(`INSERT INTO website_previews (token, source, prospect_id, email, business, status, created_at, expires_at) VALUES (?, 'prospect', ?, ?, ?, 'BUILDING', ?, ?)`).bind(token, id, p.email, p.name, t, expires).run();
    const built = await buildAndStore(env, token, p.name, facts, { scope, prospect: true, deps });
    await env.DB.prepare(`UPDATE website_previews SET status = 'READY', page_count = ?, facts_json = ? WHERE token = ?`).bind(built.pages, factsJson(built.site), token).run();
    await env.DB.prepare(`INSERT INTO prospect_demos (token, prospect_id, status, kind, item_count, created_at, expires_at) VALUES (?, ?, 'READY', 'website', ?, ?, ?)`).bind(token, id, built.pages, t, expires).run();
    return json({ ok: true, url: viewUrl(token), pages: built.pages, from: site ? "their website" : "their listing" });
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    await env.DB.prepare(`UPDATE website_previews SET status = 'FAILED', error = ? WHERE token = ?`).bind(reason, token).run().catch(() => null);
    await env.DB.prepare(`INSERT INTO prospect_demos (token, prospect_id, status, kind, error, created_at, expires_at) VALUES (?, ?, 'FAILED', 'website', ?, ?, ?)`).bind(token, id, reason, t, t).run();
    return json({ ok: false, skip: reason });
  }
}

// Previews already emailed to prospects (Nov 10, 2026, owner): pages are frozen when built, so ones made before the
// generator (one design) or before later template changes are rebuilt in place, same token, with today's designs.
// From the stored site and copy when there is one (no AI, keeps anything customized); otherwise from what the
// preview was built from. A few per cron tick; rebuilt_at marks each one done.
async function rebuildProspectSites(env, { now = Date.now(), limit = 4, deps = {} } = {}) {
  if (!env.DB || !env.ASSETS) return [];
  const { results = [] } = await env.DB.prepare(`
      SELECT token, business, facts_json FROM website_previews
      WHERE source = 'prospect' AND status = 'READY' AND rebuilt_at IS NULL AND expires_at > ?
      ORDER BY created_at LIMIT ?`).bind(new Date(now).toISOString(), limit).all();
  const done = [];
  for (const row of results) {
    try {
      const data = parseJsonOrNull(await (await env.ASSETS.get(`website-previews/${row.token}/data.json`))?.text());
      if (data?.site && data?.copy) {
        const { site, copy, ...extra } = data;
        await storeDesigns(env, row.token, site, copy, { prospect: true, extra });
      } else {
        const facts = parseJsonOrNull(row.facts_json) || {};
        await buildAndStore(env, row.token, row.business, facts, { scope: { entityType: "WEBSITE_PREVIEW", entityId: row.token }, prospect: true, deps });
      }
      await env.DB.prepare(`UPDATE website_previews SET rebuilt_at = ? WHERE token = ?`).bind(new Date(now).toISOString(), row.token).run();
      done.push({ token: row.token, ok: true });
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      await env.DB.prepare(`UPDATE website_previews SET rebuilt_at = ?, error = ? WHERE token = ?`).bind(new Date(now).toISOString(), `rebuild: ${reason}`, row.token).run();
      done.push({ token: row.token, ok: false, reason });
    }
  }
  return done;
}

// After a Website Package purchase: the intake form starts filled in from the buyer's latest preview (same email).
async function prefillFromPreview(env, email) {
  if (!email || !env.DB) return {};
  const row = await env.DB.prepare(`SELECT facts_json FROM website_previews WHERE email = ? AND status = 'READY' ORDER BY created_at DESC LIMIT 1`).bind(String(email).toLowerCase()).first().catch(() => null);
  const facts = parseJsonOrNull(row?.facts_json) || {};
  const out = {};
  for (const key of ["kind", "about", "offerings", "phone", "address", "hours"]) if (typeof facts[key] === "string" && facts[key]) out[key] = facts[key];
  return out;
}

// ---------- One reminder before the preview ends (owner, Nov 7, 2026) ----------
// Same rule as menu previews (public-preview.js runPreviewReminders): one email about 2 days in, 9 am to 7 pm Pacific,
// only with 3+ hours left, never to the owner's inbox, and not when a paid order already uses this preview. Prospect
// demos have their own outreach and are left out. Runs on the half-hour cron tick (the menu one runs on the hour), up
// to 10 previews a tick, so the two never share a tick's D1 budget.
const REMINDER_AFTER_HOURS = 46;
const REMINDER_MIN_LEFT_HOURS = 3;
const pacificHour = (ms) => Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Los_Angeles" }).format(new Date(ms)));
const endsText = (iso) => new Date(iso).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

async function runWebsitePreviewReminders(env, { now = Date.now(), force = false } = {}) {
  if (!env.DB) return [];
  const minute = new Date(now).getUTCMinutes();
  if (!force && (minute < 30 || minute >= 35 || pacificHour(now) < 9 || pacificHour(now) >= 19)) return [];
  const { results = [] } = await env.DB.prepare(`
      SELECT token, email, business, expires_at FROM website_previews
      WHERE status = 'READY' AND source IN ('public', 'rep') AND reminder_sent_at IS NULL AND created_at <= ? AND expires_at > ?
      ORDER BY created_at ASC LIMIT 10
    `).bind(new Date(now - REMINDER_AFTER_HOURS * 3600000).toISOString(), new Date(now + REMINDER_MIN_LEFT_HOURS * 3600000).toISOString()).all();
  const owner = String(ownerEmailAddress(env) || "").toLowerCase();
  const sent = [];
  for (const row of results) {
    const mark = () => env.DB.prepare(`UPDATE website_previews SET reminder_sent_at = ? WHERE token = ?`).bind(new Date(now).toISOString(), row.token).run();
    const email = String(row.email || "").trim().toLowerCase();
    // Already bought from this preview (checkout stores site_preview on the order item): nothing to remind about.
    // Matched on the field, not LIKE: D1 refuses a LIKE pattern over 50 bytes and this one was 55, so the check never
    // found an order and buyers who had already ordered were reminded too (found Nov 13, 2026).
    const ordered = await env.DB.prepare(`SELECT 1 AS x FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE json_extract(oi.metadata_json, '$.site_preview') = ? AND o.payment_status = 'PAID' LIMIT 1`)
      .bind(row.token).first().catch(() => null);
    if (!email || email === owner || ordered) { await mark(); continue; }
    const url = viewUrl(row.token);
    const ends = endsText(row.expires_at);
    const result = await sendTransactionalEmail(env, {
      to: email,
      subject: `Your website preview ends ${ends}`,
      html: brandedEmailHtml({
        preheader: `${DESIGNS.length} designs of your website, free until ${ends}.`,
        eyebrow: "YOUR WEBSITE",
        heading: `${row.business}'s website preview ends soon`,
        paragraphs: [
          `Your free website preview ends <strong>${escapeHtml(ends)}</strong> (Pacific time).`,
          `Haven't picked a design yet? Tap <strong>Generate site</strong> to see all ${DESIGNS.length}, and <strong>Customize</strong> to add your logo, photos, color and details.`,
          `When one looks right, tap <strong>Choose this site</strong>: ${SITE_FILES_PRICE} for the whole site as files you own, or add Website Care and we host it for you.`
        ],
        buttons: [{ label: "See my website designs", url, primary: true }],
        footnote: "This is the only reminder we'll send about this preview."
      }),
      text: `Your website preview ends ${ends} (Pacific).\nSee all ${DESIGNS.length} designs: ${url}\nTap Choose this site (${SITE_FILES_PRICE}) on the one you want.\nThis is the only reminder about this preview.`,
      idempotencyKey: `website-preview-reminder/${row.token}`, purpose: "WEBSITE_PREVIEW", templateKey: "website_preview_reminder_v1"
    }).catch((error) => ({ ok: false, error }));
    if (result?.ok) { await mark(); sent.push(row.token); }
  }
  return sent;
}

export { handleWebsitePreviewText, EXTRA_PAGE_CENTS, extraPageCount, handleWebsitePreviewFullSite, handleWebsitePreviewPhoto, movePhoto, runWebsitePreviewReminders, rebuildProspectSites, detailFields, hideNameField, designUrl, chooseUrl, wrapDesign, storeDesigns, handleWebsitePreviewCreate, handleWebsitePreviewView, handleWebsitePreviewState, handleWebsitePreviewHandoff, handleWebsitePreviewCustomize, handleWebsitePreviewImage, applyOwnForm, MAX_PHOTOS, handleProspectSiteDemo, prefillFromPreview, offeringsFromMenu, wrapPage, fallbackCopy, PREVIEW_HOURS, PER_NETWORK_DAY };
