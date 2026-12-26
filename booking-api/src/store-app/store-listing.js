// Stage 11 part 2: a restaurant's store listing, the owner's approval, submission and review status.
//
//   WAITING_SUBMIT_APPROVAL  the build run also took the listing pictures (POST /api/store-build/listing, OIDC): iPhone
//                            and Android screenshots of the real app, the Play icon and feature graphic. Once they're
//                            all in, the tick writes the listing text and emails the owner a preview link (signed, no
//                            token to remember). The page shows the text (editable) and pictures; Approve -> the next
//                            tick submits to Apple and Google with the restaurant's keys (store-submit.js) -> IN_REVIEW.
//                            A store refusing the submission emails the owner its words; Approve again retries.
//   IN_REVIEW                checked hourly: Apple's version state; Google's public store page. Both live -> LIVE and
//                            the buyer gets the store links. Apple rejects -> REJECTED and the owner gets the steps
//                            (reply in Resolution Center, then Build again). Google silent for 14 days -> owner alerted.
// Test orders (Stripe test mode) never reach the stores: approval records a sandbox submission and goes straight to
// LIVE with the buyer email marked as a test (Working rules: test orders never trigger real fulfilment).
//
//   POST /api/store-build/listing?store_app=<id>&name=<ios-1..5|android-1..5|play-icon|feature>   (OIDC) one PNG
//   GET  /api/store-app/<id>/listing?t=                    the owner's preview; POST approves (with any edited text)
//   GET  /api/store-app/<id>/listing/<name>.png?t=         a preview picture
import { ownerEmailAddress, publicBaseUrl } from "../lib/config.js";
import { brandedEmailHtml, escapeHtml, sendTransactionalEmail } from "../lib/email.js";
import { nowIso, simplePage } from "../lib/http.js";
import { signLinkToken, verifyLinkToken } from "../lib/links.js";
import { isTestOrder, loadDeliveryContext } from "../approvals/release.js";
import { buildTarget, nextVersion, rebuildLink } from "./store-build.js";
import { engagementSettings } from "../producers/guest-app/engage.js";
import { parseOfferings } from "../producers/website/build.js";
import { storeScope } from "./restaurant-keys.js";
import { kindOf } from "../producers/guest-app/build.js";
import { loadCredential } from "./keys.js";
import { parseServiceAccount } from "./google.js";
import { appleStatus, googleLive, submitApple, submitGoogle } from "./store-submit.js";

const LISTING_KIND = "storeapp-listing";
// Up to 5 screenshots per store: the hybrid apps take one per tab (4 for Menu-made, 5 for Nino); the Nov 9 builds were
// refused at ios-4 when only 3 were allowed. Apple takes up to 10, Google Play up to 8.
const IMAGE_NAMES = ["ios-1", "ios-2", "ios-3", "ios-4", "ios-5", "android-1", "android-2", "android-3", "android-4", "android-5", "play-icon", "feature"];
const REQUIRED = ["ios-1", "android-1", "android-2", "play-icon", "feature"];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const POLL_MS = 3600000;
const GOOGLE_SILENT_MS = 14 * 86400000;
const imageKey = (id, name) => `store-app/${id}/listing/${name}.png`;
const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
const LIMITS = { name: 30, subtitle: 30, keywords: 100, promo: 170, description: 4000, play_title: 30, play_short: 80, play_full: 4000 };

// ---------- Listing text (pure) ----------

function cut(text, max) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const at = t.lastIndexOf(" ", max);
  return t.slice(0, at > max * 0.6 ? at : max).replace(/[\s,;:-]+$/, "");
}

// A shop or a services business (Guest App business_type): no counter, so no hours, directions or "come in" wording.
function nonRestaurantListing(data, { businessName, baseUrl, kind, year }) {
  const name = cut(data.app_name || businessName || "Our app", 30);
  let sections = [];
  try { sections = parseOfferings(data.menu).map((s) => String(s.name || "").trim()).filter(Boolean).slice(0, 4); } catch { sections = []; }
  const order = /^https:\/\//.test(String(data.order_url || ""));
  const shop = kind === "shop";
  const features = [shop ? "Browse the shop" : "See our services and prices", "see what's new",
    ...(order ? [shop ? "shop online in one tap" : "get started in one tap"] : []), ...(String(data.phone || "").trim() ? ["call us in one tap"] : [])];
  const list = `${features.slice(0, -1).join(", ")} and ${features.at(-1)}`;
  const description = [
    `The official app of ${name}.`,
    `${list[0].toUpperCase()}${list.slice(1)}.`,
    sections.length ? `${shop ? "In the shop" : "Services"}: ${sections.join(", ")}.` : "",
    "Turn on notifications to hear what's new first."
  ].filter(Boolean).join("\n\n");
  const nameWords = new Set(String(name).toLowerCase().split(/[^a-z0-9']+/));
  const keywordParts = (shop ? ["shop", "store", "designs", "news"] : ["services", "pricing", "news"]).concat(order ? [shop ? "buy" : "order"] : [])
    .filter((w, i, a) => w && !nameWords.has(w) && a.indexOf(w) === i);
  let keywords = "";
  for (const w of keywordParts) if ((keywords ? `${keywords},${w}` : w).length <= 100) keywords = keywords ? `${keywords},${w}` : w;
  return {
    name, subtitle: shop ? "Shop and news" : "Services and news", keywords, description: description.slice(0, 4000),
    promo: cut(shop ? "The full shop and our latest news, always up to date." : "Our services and latest news, always up to date.", 170),
    play_title: name, play_short: cut(`${name}: ${shop ? "shop" : "services"} and news.`, 80), play_full: description.slice(0, 4000),
    support_url: `${baseUrl}/contact.html`, marketing_url: "", privacy_url: `${baseUrl}/privacy.html`, copyright: `${year} ${cut(businessName || name, 60)}`
  };
}

// data = the Guest App's answers (guest_apps.data_json); rewards = its rewards card is on.
function listingText(data, { businessName, baseUrl, rewards = false, year = new Date().getUTCFullYear() }) {
  const kind = kindOf(data);
  if (kind !== "menu") return nonRestaurantListing(data, { businessName, baseUrl, kind, year });
  const name = cut(data.app_name || businessName || "Our restaurant", 30);
  let sections = [];
  try { sections = parseOfferings(data.menu).map((s) => String(s.name || "").trim()).filter(Boolean).slice(0, 4); } catch { sections = []; }
  const city = (String(data.address || "").split(",").map((s) => s.trim()).filter(Boolean)[1] || "").replace(/\d+/g, "").trim();
  const order = /^https:\/\//.test(String(data.order_url || ""));
  const features = [
    "Browse the full menu", "see today's specials", "check our hours", "get directions or call in one tap",
    ...(order ? ["order online"] : []), ...(rewards ? ["collect a visit on your rewards card every time you come in"] : [])
  ];
  const list = `${features.slice(0, -1).join(", ")} and ${features.at(-1)}`;
  const description = [
    `The official app of ${name}${city ? ` in ${city}` : ""}.`,
    `${list[0].toUpperCase()}${list.slice(1)}.`,
    sections.length ? `On the menu: ${sections.join(", ")}.` : "",
    "Turn on notifications to hear about new specials first.",
    data.address ? `Find us at ${String(data.address).trim()}.` : ""
  ].filter(Boolean).join("\n\n");
  // Apple already searches the app name, so its words would waste the 100 characters.
  const nameWords = new Set(String(name).toLowerCase().split(/[^a-z0-9']+/));
  const keywordParts = [city.toLowerCase(), "menu", "restaurant", "food", "specials", ...(rewards ? ["rewards"] : []), ...(order ? ["order"] : []), "hours"]
    .filter((w, i, a) => w && w.length > 1 && !nameWords.has(w) && a.indexOf(w) === i);
  let keywords = "";
  for (const w of keywordParts) if ((keywords ? `${keywords},${w}` : w).length <= 100) keywords = keywords ? `${keywords},${w}` : w;
  const subtitle = rewards ? "Menu, specials and rewards" : "Menu, specials and hours";
  return {
    name, subtitle, keywords, description: cut(description, 4000).length === description.length ? description : description.slice(0, 4000),
    promo: cut(`${rewards ? "Collect a visit every time you come in. " : ""}Today's specials and the full menu, always up to date.`, 170),
    play_title: name, play_short: cut(`${name}: menu, specials, hours${rewards ? " and rewards" : ""}.`, 80), play_full: description.slice(0, 4000),
    support_url: `${baseUrl}/contact.html`, marketing_url: "", privacy_url: `${baseUrl}/privacy.html`, copyright: `${year} ${cut(businessName || name, 60)}`
  };
}

// ---------- Rows ----------

async function listingRow(env, id) {
  return env.DB.prepare(`SELECT * FROM store_app_listings WHERE store_app_id = ?`).bind(id).first();
}
async function upsertListing(env, id, fields) {
  const t = nowIso();
  await env.DB.prepare(`INSERT OR IGNORE INTO store_app_listings (store_app_id, images_json, created_at, updated_at) VALUES (?, '{}', ?, ?)`).bind(id, t, t).run();
  const keys = Object.keys(fields);
  if (!keys.length) return;
  await env.DB.prepare(`UPDATE store_app_listings SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE store_app_id = ?`).bind(...keys.map((k) => fields[k]), t, id).run();
}
const parse = (text, fallback) => { try { return JSON.parse(text || "") ?? fallback; } catch { return fallback; } };

async function appData(env, storeApp) {
  const row = await env.DB.prepare(`SELECT slug, data_json FROM guest_apps WHERE project_id = ?`).bind(storeApp.project_id).first();
  return { slug: row?.slug || "", data: parse(row?.data_json, {}) };
}

// ---------- Pictures from the build ----------

async function handleListingImage(request, env) {
  const target = await buildTarget(request, env);
  if (target.error) return target.error;
  if (!target.storeApp) return json({ ok: true, stored: false }); // the owner's sample build has no listing
  const name = new URL(request.url).searchParams.get("name") || "";
  const out = await storeListingImage(env, target.storeApp, name, new Uint8Array(await request.arrayBuffer()));
  return json(out.body, out.status);
}

// One listing picture for one store app (the self-test calls this directly). -> { status, body }
async function storeListingImage(env, storeApp, name, bytes) {
  const json = (data, status = 200) => ({ status, body: data });
  if (!IMAGE_NAMES.includes(name)) return json({ ok: false, error: `name must be one of ${IMAGE_NAMES.join(", ")}` }, 400);
  if (bytes.length > MAX_IMAGE_BYTES) return json({ ok: false, error: "Too large" }, 413);
  if (bytes.length < 100 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return json({ ok: false, error: "Not a PNG" }, 422);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = { w: v.getUint32(16), h: v.getUint32(20) };
  await env.ASSETS.put(imageKey(storeApp.id, name), bytes, { httpMetadata: { contentType: "image/png" } });
  const row = await listingRow(env, storeApp.id);
  const images = { ...parse(row?.images_json, {}), [name]: { ...size, at: nowIso() } };
  await upsertListing(env, storeApp.id, { images_json: JSON.stringify(images) });
  return json({ ok: true, stored: bytes.length, ...size });
}

// ---------- The owner's preview and approval ----------

async function previewLink(env, id) {
  const token = await signLinkToken(env, { kind: LISTING_KIND, id, ttlDays: 30 });
  return { token, url: `${publicBaseUrl(env)}/api/store-app/${id}/listing?t=${encodeURIComponent(token)}` };
}

function field(key, label, value, rows = 1) {
  const max = LIMITS[key];
  const input = rows > 1
    ? `<textarea name="${key}" rows="${rows}" maxlength="${max}" style="width:100%;font:inherit">${escapeHtml(value)}</textarea>`
    : `<input name="${key}" value="${escapeHtml(value)}" maxlength="${max}" style="width:100%;font:inherit;padding:6px;box-sizing:border-box">`;
  return `<p><label><strong>${label}</strong> <span style="font-size:13px">(up to ${max} characters)</span><br>${input}</label></p>`;
}

async function handleListingPage(request, env, id) {
  if (!env.DB) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const url = new URL(request.url);
  let token = url.searchParams.get("t") || "";
  let form = null;
  if (request.method === "POST") { try { form = await request.formData(); token = String(form.get("t") || token); } catch { form = null; } }
  const payload = await verifyLinkToken(env, token, [LISTING_KIND], id);
  if (!payload || payload.expired) return simplePage(403, "This link has expired or isn't valid", "<p>Ask Claude for a fresh preview link.</p>");
  const storeApp = await env.DB.prepare(`SELECT * FROM store_apps WHERE id = ?`).bind(id).first();
  const row = await listingRow(env, id);
  const listing = parse(row?.listing_json, null);
  if (!storeApp || !listing) return simplePage(404, "Not ready", "<p>The listing isn't ready yet.</p>");
  if (storeApp.status !== "WAITING_SUBMIT_APPROVAL") return simplePage(200, "Already sent", `<p>This listing was already approved (status: ${escapeHtml(storeApp.status)}).</p>`);

  if (form) {
    const edited = { ...listing };
    for (const key of Object.keys(LIMITS)) {
      const value = form.get(key);
      if (typeof value !== "string") continue;
      const clean = value.replace(/\r\n/g, "\n").trim();
      if (!clean && ["name", "description", "play_title", "play_short", "play_full"].includes(key)) return simplePage(400, "Something is empty", `<p>${escapeHtml(key)} can't be empty. Go back and fill it in.</p>`);
      if (clean.length > LIMITS[key]) return simplePage(400, "Too long", `<p>${escapeHtml(key)} is over ${LIMITS[key]} characters. Go back and shorten it.</p>`);
      edited[key] = clean;
    }
    if (edited.keywords) edited.keywords = edited.keywords.split(",").map((k) => k.trim()).filter(Boolean).join(",").slice(0, 100);
    await upsertListing(env, id, { listing_json: JSON.stringify(edited), approved_at: nowIso(), submit_error: null });
    return simplePage(200, "Approved", "<p>It goes to Apple and Google within 5 minutes. You'll get an email if either store refuses it, and the restaurant gets one when the app is live.</p>");
  }

  const img = (name, w) => `<img src="/api/store-app/${escapeHtml(id)}/listing/${name}.png?t=${encodeURIComponent(token)}" alt="${name}" style="width:${w}px;border:1px solid #ddd;border-radius:8px;margin:4px">`;
  const images = parse(row.images_json, {});
  const { data } = await appData(env, storeApp);
  return simplePage(200, `Store listing: ${listing.name}`, `<p>App <strong>${escapeHtml(storeApp.bundle_id)}</strong>. Edit anything below, then press <strong>Approve and submit</strong>. Apple and Google review it (usually 1-3 days); approval isn't guaranteed.</p>
${row.submit_error ? `<p style="color:#a11"><strong>Last try:</strong> ${escapeHtml(row.submit_error)}</p>` : ""}
<h2 style="font-size:18px">Pictures</h2>
<p>${IMAGE_NAMES.filter((n) => n.startsWith("ios-") && images[n]).map((n) => img(n, 150)).join("")}</p>
<p>${IMAGE_NAMES.filter((n) => n.startsWith("android-") && images[n]).map((n) => img(n, 150)).join("")}</p>
<p>${images["play-icon"] ? img("play-icon", 96) : ""} ${images.feature ? img("feature", 320) : ""}</p>
<form method="post" action="/api/store-app/${escapeHtml(id)}/listing"><input type="hidden" name="t" value="${escapeHtml(token)}">
<h2 style="font-size:18px">App Store</h2>
${field("name", "Name", listing.name)}${field("subtitle", "Subtitle", listing.subtitle)}${field("promo", "Promotional text", listing.promo, 2)}
${field("description", "Description", listing.description, 8)}${field("keywords", "Keywords (commas, no spaces needed)", listing.keywords)}
<h2 style="font-size:18px">Google Play</h2>
${field("play_title", "Title", listing.play_title)}${field("play_short", "Short description", listing.play_short)}${field("play_full", "Full description", listing.play_full, 8)}
<p style="font-size:13px">Review contact for Apple: ${escapeHtml(data.phone || "the restaurant's phone")}. Support and privacy pages: ${escapeHtml(listing.support_url)}, ${escapeHtml(listing.privacy_url)}.</p>
<p><button type="submit">Approve and submit</button></p></form>`);
}

async function handleListingImageView(request, env, id, name) {
  const payload = await verifyLinkToken(env, new URL(request.url).searchParams.get("t"), [LISTING_KIND], id);
  if (!payload || payload.expired || !IMAGE_NAMES.includes(name)) return new Response("Not found", { status: 404 });
  const obj = await env.ASSETS.get(imageKey(id, name));
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body, { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=300" } });
}

// ---------- Emails ----------

async function emailOwner(env, storeApp, subject, heading, paragraphs, buttons, key) {
  return sendTransactionalEmail(env, {
    to: ownerEmailAddress(env), subject,
    html: brandedEmailHtml({ preheader: heading, eyebrow: "STORE APP", heading, paragraphs, buttons, rows: [["App", storeApp.bundle_id]] }),
    text: `${heading}\n\n${paragraphs.map((p) => p.replace(/<[^>]+>/g, "")).join("\n\n")}\n\n${buttons.map((b) => `${b.label}: ${b.url}`).join("\n")}`,
    idempotencyKey: `store-listing/${storeApp.id}/${key}`, purpose: "OWNER_ACTION", templateKey: "store_listing_owner_v1"
  }).catch(() => ({ ok: false }));
}

async function emailBuyerLive(env, storeApp, context, links, test) {
  const { data } = await appData(env, storeApp);
  const name = String(data.app_name || "Your app");
  const paragraphs = [
    `${escapeHtml(name)} is live in the App Store and Google Play. Share these links with your guests, or put them next to your menu QR code.`,
    "Menu and specials changes reach the app by themselves. To send your guests a notification, use the link in your monthly email."
  ];
  return sendTransactionalEmail(env, {
    to: context.customer_email,
    subject: `${test ? "[TEST] " : ""}${name} is live in the App Store and Google Play`,
    html: brandedEmailHtml({ preheader: "Your app is live.", eyebrow: "STORE APP", heading: `${name} is live`, paragraphs,
      buttons: [{ label: "App Store", url: links.apple, primary: true }, { label: "Google Play", url: links.google }] }),
    text: `${paragraphs.join("\n\n").replace(/<[^>]+>/g, "")}\n\nApp Store: ${links.apple}\nGoogle Play: ${links.google}`,
    idempotencyKey: `store-live/${storeApp.id}`, purpose: "DELIVERY", templateKey: "store_app_live_v1",
    context: { customerId: context.customer_id, businessId: context.business_id, orderId: context.order_id, projectId: context.id }
  }).catch(() => ({ ok: false }));
}

// ---------- The tick ----------

// The owner's own apps (own-apps.js) have no phone in the app on purpose; App Review calls the owner (Nov 9, 2026).
const WITHDRAW_TRIES = 12;
const OWNER_REVIEW_PHONE = "+1 945 363 7155";

// App Store category and content-rights answer (owner, Nov 9, 2026). Restaurant apps: Food & Drink, and they show
// only the restaurant's own menu and details. Menu-made's app shows free-licence stock photos in website previews.
const OWN_APP_SETTINGS = {
  "com.menumade.menumade": { category: "BUSINESS", contentRights: "USES_THIRD_PARTY_CONTENT" },
  "com.menumade.ninobattaglia": { category: "SHOPPING", contentRights: "DOES_NOT_USE_THIRD_PARTY_CONTENT" }
};

// Support and privacy pages for the owner's own apps that are not about Menu-made (owner, Nov 10, 2026: the Nino app's
// privacy policy pointed at menu-made.com/privacy.html). Applied when the preview is written and again at submission,
// so a listing saved before this still goes out with the right addresses.
const OWN_APP_URLS = {
  "com.menumade.ninobattaglia": { support_url: "https://ninobattaglia.com/support.html", privacy_url: "https://ninobattaglia.com/support.html#privacy" }
};
function withOwnUrls(storeApp, listing) {
  const urls = Number(storeApp?.own_app) === 1 ? OWN_APP_URLS[storeApp.bundle_id] : null;
  return urls && listing ? { ...listing, ...urls } : listing;
}

// Store listing words for the owner's own apps (Nov 10, 2026). The general listing text is written for a restaurant's
// app ("services and news"); these two apps do more than that since their rebuilds, and a listing that doesn't say
// what the app does invites a refusal. Only the preview starts from these: the owner edits and approves them there,
// and what he approved is what is sent.
const MENUMADE_ABOUT = [
  "MENU-MADE turns a food and beverage business's printed menu into a phone menu page or a whole website, right in the app.",
  "MENU GENERATOR\nTake or choose a photo of your printed menu, or pick a PDF. About a minute later it is a phone menu page, shown in twelve designs.",
  "WEBSITE GENERATOR\nThe same menu becomes a whole website with home, menu, about and contact pages, in twelve designs.",
  "THREE BUTTONS\nGenerate shows the next design. Customize adds your logo, colour and details to every design. The last button takes the design on screen to checkout.",
  "Previews are free and stay up for 3 days. No sign-in is needed to make one.",
  "ALSO IN THE APP\nPlans and prices, our other services, examples of our work and a way to reach us. Turn on notifications to hear what's new."
].join("\n\n");
const NINO_ABOUT = [
  "The shop app of Nino Battaglia, a San Francisco artist who sells his own original designs on shirts and more.",
  "SHOP IN THE APP\nPick a design, then the product, colour and size, and add it to your cart. The cart takes your address and shows delivery prices, and you finish on a secure card page.",
  "NEW DESIGNS FIRST\nNew designs reach the app 24 hours before the website.",
  "REWARDS\nYour 3rd shirt bought in the app earns a free 8x10 canvas and your 6th a free hoodie. Then it starts again.",
  "IDEAS\nSuggest what Nino should draw next and vote on other people's ideas.",
  "WORK\nSee Nino's graphic design and branding work and start a project like it.",
  "Turn on notifications to hear about new designs first. No account is needed."
].join("\n\n");
const OWN_APP_TEXT = {
  "com.menumade.menumade": {
    // Google Play title (owner, Nov 13, 2026: "Change the Menu-Made app label on google to MΞNU like the Apple
    // version"; Nov 14 after the competitor review: keep MΞNU first but add the words owners search for, since the
    // title weighs most in Play search). 30 characters, Google's limit. The App Store name stays MENU-MADE (name).
    play_title: "M\u039eNU \u2013 QR Menu & Website Maker",
    subtitle: "Menu and website generator", keywords: "menu,qr,website,builder,generator,cafe,bar,bakery,food,online menu,business",
    promo: "Turn a photo of your printed menu into a phone menu page or a whole website. Twelve designs each, right in the app.",
    description: MENUMADE_ABOUT, play_short: "Turn your printed menu into a phone menu page or a whole website.", play_full: MENUMADE_ABOUT,
    // What's New for the next update (version 1.0.1, Nov 2026).
    whats_new: "More designs: your menu and your website now come in twelve designs each. Already have a website? The website generator can rebuild it from its address. Plus a new app icon."
  },
  "com.menumade.ninobattaglia": {
    subtitle: "Shirts, rewards and ideas", keywords: "shirts,tees,art,artist,designs,san francisco,hoodie,rewards,shop,gifts",
    promo: "New designs land here 24 hours before the website. Buy in the app and earn a free canvas and hoodie.",
    description: NINO_ABOUT, play_short: "Nino Battaglia's shirts and designs: shop, rewards and ideas.", play_full: NINO_ABOUT
  }
};
function withOwnText(storeApp, listing) {
  const text = Number(storeApp?.own_app) === 1 ? OWN_APP_TEXT[storeApp.bundle_id] : null;
  return text && listing ? { ...listing, ...text } : listing;
}

// App Review notes for the owner's own apps (hybrid apps, hybrid.js). Written for guidelines 2.1 (how to reach every
// feature, no sign-in needed), 4.2 (native screens, not a wrapped site) and 3.1.3(e) (payment for goods and services
// used outside the app goes through the website's card checkout, not In-App Purchase).
const OWN_APP_NOTES = {
  "com.menumade.menumade": "Menu-Made's app for food and beverage business owners. No sign-in is needed to use it. Native tabs: Home (how it works), Preview (two generators that run inside the app: take or choose a photo of a printed menu, or pick a PDF, and see it as a phone menu page or as a whole website in twelve designs each, shown on the app's own screen with the app's Generate, Customize and order buttons; from November through December a third one, the Holiday menu generator, is listed first and shows a Christmas or New Year's Eve menu in six holiday designs the same way), Plans (monthly plans and prices) and Account (the owner's account, a list of services with prices, our work and contact). Push notifications are optional; the app works fully without them. Payment: plans are business services Menu-Made performs outside the app (menu pages, websites, Google profile and social media management for the business), so checkout opens menu-made.com's card checkout in the in-app browser, per guideline 3.1.3(e); nothing digital is unlocked inside the app. Accounts are made only by buying a plan on the website; signing in uses a link emailed to the buyer. Contact: info@menu-made.com.",
  "com.menumade.ninobattaglia": "PURPOSE AND AUDIENCE: the shop app of Nino Battaglia, a San Francisco artist who sells his own original shirt designs. It is for his fans and shoppers: browse new designs (they appear in the app 24 hours before the website), buy shirts, earn rewards and suggest what Nino should draw next. SETUP AND ACCESS: no account and no sign-in; open the app and every feature is available. Native tabs: Shop (designs and products), Ideas (suggest a design idea, vote on others), Rewards (an in-app card: the 3rd shirt bought through the app earns a free 8x10 canvas, the 6th a free hoodie), Cart and Work (Nino's portfolio). USER CONTENT (guideline 1.2): ideas are the only user posts. Every idea is held until Nino approves it from an email before anyone sees it; every idea on the board has Report (it leaves the board at once and Nino reviews it) and Hide this person (hides that author's ideas on the device); posts with links are refused and posting is rate limited; terms at https://ninobattaglia.com/terms.html, contact nino@menu-made.com. BUYING: the product (shirt, hoodie, mug and more), color, size and quantity are chosen on the design's screen in the app; the Cart tab holds the cart, takes the delivery address and shows delivery prices. PAYMENT: shirts are physical goods printed and shipped to the buyer, so only the card payment opens on Stripe's secure payment page in the in-app browser, per guideline 3.1.3(e); nothing digital is sold. EXTERNAL SERVICES: Stripe (the card payment page), Printful (printing and shipping), Cloudflare (hosting and the shop API), Apple Push Notification service via Firebase Cloud Messaging (optional new-design notifications; the app works fully without them), Resend (emails to the owner). REGIONS: the app works the same in every region; shipping options and costs at checkout depend on the address. REGULATION: not a regulated industry; every design is Nino Battaglia's own original artwork."
};

async function listingImages(env, storeApp) {
  const images = {};
  for (const name of IMAGE_NAMES) {
    const obj = await env.ASSETS.get(imageKey(storeApp.id, name));
    if (obj) images[name] = new Uint8Array(await obj.arrayBuffer());
  }
  return images;
}

// previousGoogle = what Google answered the last time this app was sent (store_app_listings.google_json).
async function sendGoogle(env, storeApp, listing, images, deps, previousGoogle = {}) {
  let play = null;
  try { play = await loadCredential(env, storeScope(storeApp), "GOOGLE_PLAY_ACCOUNT"); } catch { play = null; }
  const sa = play ? parseServiceAccount(play.p8) : null;
  if (!sa) return { ok: false, step: "keys", message: "No Google Play access on file for this restaurant." };
  // Sent before and not public yet = Google's first review may still be running; submitGoogle then checks and holds.
  const firstReviewSent = Boolean(previousGoogle?.ok && !previousGoogle?.live);
  const result = await submitGoogle({ sa, packageName: storeApp.bundle_id, listing, images, firstReviewSent }, deps);
  return result.held ? { ...previousGoogle, ok: true, held: true } : result;
}

async function submitBoth(env, storeApp, listing, context, deps, previous = {}) {
  const scope = storeScope(storeApp);
  const images = await listingImages(env, storeApp);
  const { data } = await appData(env, storeApp);
  const out = { apple: null, google: null };
  let apiKey = null;
  try { apiKey = await loadCredential(env, scope, "APPLE_API_KEY"); } catch { apiKey = null; }
  // Apple's reviewer calls this number; it is never shown in the app. A made-up number is refused (409), so with no
  // number the owner is told what's missing instead.
  const reviewPhone = String(data.review_phone || data.phone || "").trim() || (Number(storeApp.own_app) === 1 ? OWNER_REVIEW_PHONE : "");
  out.apple = !apiKey ? { ok: false, step: "keys", message: "No App Store Connect key on file for this restaurant." }
    : !reviewPhone ? { ok: false, step: "review contact", message: "Apple needs a phone number for its reviewer to call, and this app has none. Add the business phone to the app's details, then approve again." }
    : await submitApple({
      creds: apiKey, bundleId: storeApp.bundle_id, listing, images,
      contact: { first_name: context.first_name || "Restaurant", last_name: context.last_name || "Owner", phone: reviewPhone, email: context.customer_email },
      reviewNotes: Number(storeApp.own_app) === 1 ? OWN_APP_NOTES[storeApp.bundle_id] || "" : "",
      settings: (Number(storeApp.own_app) === 1 && OWN_APP_SETTINGS[storeApp.bundle_id]) || { category: "FOOD_AND_DRINK", contentRights: "DOES_NOT_USE_THIRD_PARTY_CONTENT" }
    }, deps);
  // Apple is still taking an earlier build out of its queue: the tick comes back; Google is not sent twice meanwhile.
  if (out.apple.retry) return out;
  out.google = await sendGoogle(env, storeApp, listing, images, deps, previous.google);
  return out;
}

// deps: { fetchImpl } for Apple and Google; { only } = one store app id (the self-test's scaffold).
async function advanceStoreListings(env, now = Date.now(), deps = {}) {
  if (!env.DB) return { moved: 0 };
  const rows = (deps.only
    ? await env.DB.prepare(`SELECT * FROM store_apps WHERE id = ? AND status IN ('WAITING_SUBMIT_APPROVAL', 'IN_REVIEW')`).bind(deps.only).all()
    : await env.DB.prepare(`SELECT * FROM store_apps WHERE status IN ('WAITING_SUBMIT_APPROVAL', 'IN_REVIEW') ORDER BY updated_at LIMIT 10`).all()).results || [];
  let moved = 0;
  for (const storeApp of rows) {
    const row = await listingRow(env, storeApp.id);
    const context = await loadDeliveryContext(storeApp.project_id, env);
    if (!context) continue;
    const test = isTestOrder(context);

    if (storeApp.status === "WAITING_SUBMIT_APPROVAL") {
      const images = parse(row?.images_json, {});
      if (!REQUIRED.every((n) => images[n])) continue;
      // A new build (the row moved since the last preview) gets a fresh preview.
      if (!row.preview_sent_at || row.preview_sent_at < storeApp.updated_at) {
        const { data } = await appData(env, storeApp);
        let rewards = false;
        try { rewards = Boolean(engagementSettings(data).loyalty.enabled); } catch { rewards = false; }
        const listing = withOwnText(storeApp, withOwnUrls(storeApp, listingText(data, { businessName: context.business_name, baseUrl: publicBaseUrl(env), rewards })));
        await upsertListing(env, storeApp.id, { listing_json: JSON.stringify(listing), approved_at: null, submit_error: null });
        const { url } = await previewLink(env, storeApp.id);
        const sent = await emailOwner(env, storeApp, `${test ? "[TEST] " : ""}Approve the store listing for ${listing.name}`, "Store listing ready for your OK",
          [`${escapeHtml(context.business_name || "A restaurant")}'s app is built and uploaded. The preview shows the App Store and Google Play text and pictures; edit anything, then approve.`,
            "Before approving, make sure the hands-on steps are done in App Store Connect (age rating, App Privacy, pricing: Free) and Play Console (Data safety, content rating, target audience). A store refusing the submission emails you its reason."],
          [{ label: "Preview and approve", url, primary: true }], `preview/${storeApp.updated_at}`);
        if (sent?.ok !== false) await upsertListing(env, storeApp.id, { preview_sent_at: nowIso() });
        continue;
      }
      if (!row.approved_at || row.submitted_at >= row.approved_at) continue;
      const listing = parse(row.listing_json, null);
      if (!listing) continue;
      const t = nowIso();
      if (test) {
        await upsertListing(env, storeApp.id, { submitted_at: t, apple_json: JSON.stringify({ ok: true, sandbox: true }), google_json: JSON.stringify({ ok: true, sandbox: true }), live_at: t, live_version: nextVersion(row.live_version) });
        await env.DB.prepare(`UPDATE store_apps SET status = 'LIVE', note = 'Test order: listing approved, stores not contacted', updated_at = ? WHERE id = ? AND status = 'WAITING_SUBMIT_APPROVAL'`).bind(t, storeApp.id).run();
        if (!row.live_version) await emailBuyerLive(env, storeApp, context, { apple: `${publicBaseUrl(env)}/`, google: `${publicBaseUrl(env)}/` }, true);
        moved++;
        continue;
      }
      const before = { apple: parse(row.apple_json, {}), google: parse(row.google_json, {}) };
      const result = await submitBoth(env, storeApp, withOwnUrls(storeApp, listing), context, deps, before);
      if (result.apple.retry) {
        // Up to an hour of 5-minute tries, then it is reported like any other refusal.
        const tries = Number(before.apple.withdraw_tries || 0) + 1;
        if (tries <= WITHDRAW_TRIES) {
          await upsertListing(env, storeApp.id, { apple_json: JSON.stringify({ ...before.apple, withdraw_tries: tries }), submit_error: result.apple.message });
          continue;
        }
        // Out of tries. A sent-back review that Apple never let the API resend goes to the owner's one click; the
        // rest is reported in Apple's terms.
        result.apple = result.apple.step === "resubmit"
          ? { ok: true, appId: result.apple.appId, versionId: result.apple.versionId, build: result.apple.build, resubmit_by_hand: true, apple_said: result.apple.message }
          : { ok: false, step: result.apple.step, message: result.apple.step === "withdraw"
            ? "Apple didn't take the earlier build out of its review queue within an hour. Remove it from review in App Store Connect (the app, App Review, the submission, Remove), then approve again."
            : "Apple kept answering that it is still processing the app's pictures for an hour. Open the version in App Store Connect to see whether a screenshot failed, then approve again." };
        result.google = before.google.ok ? before.google : { ok: true, held: true };
      }
      // An update going to review doesn't take the app off the App Store: the version already on sale stays public
      // (owner, Nov 15, 2026: the site showed "App Store: coming soon" while 1.0.2 was live and 1.0.3 in review).
      if (before.apple.live || before.apple.public) result.apple = { ...result.apple, public: true };
      const errors = [["Apple", result.apple], ["Google", result.google]].filter(([, r]) => !r.ok).map(([who, r]) => `${who} (${r.step}): ${r.message}`);
      if (errors.length) {
        // Neither store is retried by itself: the owner fixes the cause and approves again (same link).
        await upsertListing(env, storeApp.id, { submitted_at: t, submit_error: errors.join(" | ").slice(0, 900), apple_json: JSON.stringify(result.apple), google_json: JSON.stringify(result.google) });
        const { url } = await previewLink(env, storeApp.id);
        await emailOwner(env, storeApp, `Store submission needs a look: ${listing.name}`, "A store didn't take the submission",
          [...errors.map(escapeHtml), "Fix what the store asks for (usually a form in App Store Connect or Play Console), then press Approve and submit again on the preview page. A store that already took it is simply sent the same listing again."],
          [{ label: "Preview and approve again", url, primary: true }], `error/${t}`);
        continue;
      }
      await upsertListing(env, storeApp.id, { submitted_at: t, submit_error: null, apple_json: JSON.stringify(result.apple), google_json: JSON.stringify(result.google), last_poll_at: t });
      const byHand = Boolean(result.apple.resubmit_by_hand);
      const note = byHand ? "Apple: updated; waits for Resubmit to App Review in App Store Connect"
        : result.google.held ? "Submitted to Apple; Google Play's first review left undisturbed, the newest build follows it"
        : result.google.draft ? "Submitted; Google Play draft waits for Send for review" : "Submitted to both stores";
      await env.DB.prepare(`UPDATE store_apps SET status = 'IN_REVIEW', note = ?, updated_at = ? WHERE id = ? AND status = 'WAITING_SUBMIT_APPROVAL'`).bind(note, t, storeApp.id).run();
      if (byHand) {
        await emailOwner(env, storeApp, `One click in App Store Connect: ${listing.name}`, "Press Resubmit to App Review",
          ["The newest build, the pictures, the listing text and the notes for Apple's reviewer are all in place. Apple sent the last review back, and it only takes that resubmission from its own website.",
            "Open App Store Connect, choose the app, then <strong>App Review</strong> in the left column. Open the submission marked <strong>Unresolved Issues</strong> and press <strong>Resubmit to App Review</strong> at the top right. Nothing else needs to be filled in."],
          [{ label: "Open App Store Connect", url: `https://appstoreconnect.apple.com/apps/${encodeURIComponent(result.apple.appId || "")}/distribution/reviewsubmissions`, primary: true }], `resubmit/${t.slice(0, 13)}`);
      }
      if (result.google.draft && !result.google.held) {
        await emailOwner(env, storeApp, `One click in Play Console: ${listing.name}`, "Send the first Android release for review",
          ["Apple has the app for review. Google takes a new app's first production release as a draft: in Play Console, open the app, Publishing overview, and press <strong>Send changes for review</strong>. Later releases go by themselves."],
          [{ label: "Open Play Console", url: "https://play.google.com/console", primary: true }], "google-draft");
      }
      moved++;
      continue;
    }

    // IN_REVIEW: hourly.
    if (row?.last_poll_at && now - Date.parse(row.last_poll_at) < POLL_MS) continue;
    const apple = parse(row?.apple_json, {});
    const google = parse(row?.google_json, {});
    const t = nowIso();
    let appleState = apple.state || null;
    if (apple.versionId && !apple.live) {
      let creds = null;
      try { creds = await loadCredential(env, storeScope(storeApp), "APPLE_API_KEY"); } catch { creds = null; }
      const s = creds ? await appleStatus({ creds, versionId: apple.versionId }, deps) : { ok: false };
      if (s.ok) {
        appleState = s.state;
        apple.state = s.state; apple.live = s.live;
        // Back in Apple's queue (or live): the by-hand resubmission was pressed.
        if (s.queued || s.live) delete apple.resubmit_by_hand;
        // While that press is still owed, the version can read as rejected; that is the old answer, not a new one.
        if (s.rejected && !apple.resubmit_by_hand) {
          await upsertListing(env, storeApp.id, { apple_json: JSON.stringify(apple), last_poll_at: t });
          await env.DB.prepare(`UPDATE store_apps SET status = 'REJECTED', note = ?, updated_at = ? WHERE id = ?`).bind(`Apple: ${s.state}`, t, storeApp.id).run();
          await emailOwner(env, storeApp, `Apple didn't approve ${storeApp.bundle_id}`, "Apple sent the app back",
            [`Apple's review status: <strong>${escapeHtml(s.state)}</strong>. The reviewer's message is in App Store Connect, App Review (Resolution Center); Apple doesn't share it through its API.`,
              "Reply there, or forward the message to Claude for the likely fix. When the fix needs a new build, press Build again; otherwise resubmit from App Store Connect."],
            [{ label: "Open App Store Connect", url: "https://appstoreconnect.apple.com/apps", primary: true }, { label: "Build again", url: await rebuildLink(env, storeApp) }], `rejected/${s.state}/${t.slice(0, 10)}`);
          continue;
        }
      }
    }
    if (!google.live && await googleLive(storeApp.bundle_id, deps)) google.live = true;
    // Google's first review finished while a newer build was held back for it: that build goes up now, as an update.
    if (google.live && google.held) {
      const listing = withOwnUrls(storeApp, parse(row?.listing_json, null));
      const sent = listing ? await sendGoogle(env, storeApp, listing, await listingImages(env, storeApp), deps, { ...google, live: true }) : { ok: false, message: "no listing" };
      if (sent.ok) { delete google.held; google.versionCode = sent.versionCode || google.versionCode; google.draft = false; google.updated_at = t; }
      else if (!google.update_alerted) {
        google.update_alerted = true;
        await emailOwner(env, storeApp, `Google Play update didn't go through: ${storeApp.bundle_id}`, "The newer Android build wasn't taken",
          [`The app is public on Google Play with its first build. Sending the newer build answered: ${escapeHtml(String(sent.message || "no detail"))}`, "Claude can read this and send it again."],
          [{ label: "Open Play Console", url: "https://play.google.com/console", primary: true }], `google-update/${t.slice(0, 10)}`);
      }
    }
    await upsertListing(env, storeApp.id, { apple_json: JSON.stringify(apple), google_json: JSON.stringify(google), last_poll_at: t });
    // Live at Apple while Google is still reviewing (a new Play account's first review can take much longer; Menu-made's
    // own app, Nov 11, 2026): Apple's live version is recorded now, so a rebuild asks for the next version (Apple
    // refuses another build of a version that is live). live_at and the buyer's email still wait for both stores.
    if (apple.live && !google.live && apple.build && !row?.live_at && row?.live_version !== apple.build) await upsertListing(env, storeApp.id, { live_version: apple.build });
    if (apple.live && google.live) {
      // The version that just went live is the one this build asked for (store-build.js nextVersion); the next
      // rebuild asks for one above it. An update of an app already live doesn't email the buyer again.
      await upsertListing(env, storeApp.id, { live_at: t, live_version: apple.build || nextVersion(row.live_version) });
      await env.DB.prepare(`UPDATE store_apps SET status = 'LIVE', note = ?, updated_at = ? WHERE id = ? AND status = 'IN_REVIEW'`)
        .bind(row.live_at ? "Update live in both stores" : "Live in both stores", t, storeApp.id).run();
      if (!row.live_at) await emailBuyerLive(env, storeApp, context, {
        apple: `https://apps.apple.com/app/id${encodeURIComponent(apple.appId || "")}`,
        google: `https://play.google.com/store/apps/details?id=${encodeURIComponent(storeApp.bundle_id)}`
      }, false);
      moved++;
    } else if (!google.live && row.submitted_at && now - Date.parse(row.submitted_at) > GOOGLE_SILENT_MS && !google.alerted) {
      google.alerted = true;
      await upsertListing(env, storeApp.id, { google_json: JSON.stringify(google) });
      await emailOwner(env, storeApp, `Google Play hasn't published ${storeApp.bundle_id}`, "Still not on Google Play after 14 days",
        [`Apple: ${escapeHtml(appleState || "unknown")}. Google Play's page for the app isn't public yet. Check Play Console, Publishing overview and Inbox, for a review result or a missing form.`],
        [{ label: "Open Play Console", url: "https://play.google.com/console", primary: true }], "google-silent");
    }
  }
  return { moved };
}

export { IMAGE_NAMES, LISTING_KIND, advanceStoreListings, storeListingImage, handleListingImage, handleListingImageView, handleListingPage, imageKey, listingText, withOwnUrls, withOwnText };
