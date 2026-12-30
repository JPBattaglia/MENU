// Free Online Menu + QR preview for anyone (owner decision Nov 4, 2026): a buyer uploads their menu on
// menu-made.com/online-menu, sees it as a phone menu, then pays to make it live. It must not be usable for free:
//   - no QR code, no hosted /api/menu/<slug> address, and a "Preview, not live" watermark on every screen;
//   - it ends after PREVIEW_HOURS (owner, Nov 7, 2026: no open limit; opens are still counted, for the stats);
//   - printing shows a notice instead of the menu;
//   - PER_EMAIL previews per email address every 30 days (the same file again reuses its preview), two per network a
//     day, PER_DAY in total a day (each build is one
//     Claude read, so the cap is also the cost ceiling).
// "Make it live" opens checkout with the same menu file already attached (no second upload).
//
//   POST /api/menu-preview/create   { request_id, email, business, tracking? }  -> { ok, url, token } | { ok:false, error }
//   GET  /api/menu-preview/view/<token>                                        the preview page (noindex, unlisted)
//   GET  /api/menu-preview/handoff/<token>                                     -> { ok, business, email, request_id }
//   GET  /api/menu-preview/view/<token>/<design>                               one of the generator's designs
//   POST /api/menu-preview/customize/<token>  multipart { design, logo?, logo_info?, logo_bg?, business_name?, hide_name?, brand? (highlight color), use_brand?, subtitle? }
//   GET  /api/menu-preview/choose/<token>/<design>                             saves the design, then "Make it live"
//
// Menu generator (owner, Nov 7, 2026, like the site generator): the menu is read once, then shown in each of the
// MENU_DESIGNS (producers/menu-qr/menu-designs.js). "Generate menu" goes to the next design, "Customize" adds a logo,
// a brand color and the line under the name (rebuilt from the stored read, no AI), and "Make it live" saves the
// design on the preview row and opens checkout. The paid menu is built in that design with the same customizing
// (draft-step.js finds the preview through the order's menu file). Previews made before this have one page,
// menu-previews/<token>.html, and are served as they were.
//
// request_id is the upload made a moment earlier through /api/inquiry (purpose "checkout": stored, no emails).
//
// Rep mode (owner, Nov 5, 2026): for in-person visits (Shift4 from January), JP opens the rep link (rep-link.js)
// on his phone, photographs a paper menu and shows the owner their own phone menu on the spot. A valid rep token
// skips the per-email, per-network and daily public limits (REP_PER_DAY caps the cost instead); the restaurant's
// email is optional (blank = the preview link goes to the owner inbox). The link is emailed to the owner inbox:
//   GET/POST /api/menu-preview/rep-link   "Email me the rep link" (always goes to the owner inbox)
// It is in every Friday numbers email too. It does not expire (owner, Dec 28, 2026); rep-link.js says how to cancel it.
import { stackSizePrices } from "../producers/menu-qr/long-prices.js";
import { r2Get, r2Put } from "../lib/r2-retry.js";
import { nowIso, parseJsonOrNull } from "../lib/http.js";
import { sandboxPass } from "../lib/owner-sandbox.js";
import { bytesToBase64 } from "../lib/util.js";
import { brandedEmailHtml, escapeHtml, sendTransactionalEmail } from "../lib/email.js";
import { MENU_FILE_TYPES, menuColors, menuFileBlock, readMenuWithClaude } from "../producers/menu-qr/claude-reader.js";
import { LOGO_MODES, buildDesignedMenuHtml, parseLogoInfo } from "../producers/menu-qr/design.js";
import { cleanMenu, diffMenus } from "../producers/menu-care/menu-edit.js";
import { checkedDate, pacificToday } from "../producers/menu-qr/dietary.js";
import { MENU_DESIGNS, designStyle, designsFor, menuDesignFor } from "../producers/menu-qr/menu-designs.js";
import { HOLIDAY_PRICING, OCCASION_NAMES, holidayDollars, holidayFirstCents, holidayPrices, holidayOnSale, holidayQuote, isOccasion, otherOccasion, prepaidCover } from "../checkout/holiday.js";
import { completePrepaidHoliday } from "../checkout/session.js";
import { frameAware, wantsJson, preflight } from "./framed.js";
import { customizeAware, draftLogo, draftPage } from "./customize-form.js";
import { sniffImage } from "../producers/website/intake.js";
import { MENU_PACKAGE_PRICING, setupWaiverOn } from "../checkout/quote.js";
import { getSiteCatalog } from "../checkout/catalog.js";
import { pausedForSale } from "../lib/switches.js";
import { ownerEmailAddress } from "../lib/config.js";
import { simplePage } from "../lib/http.js";
import { addFreeButton, freeButton } from "./free-menu.js";
import { addShowcaseButton, handleRepShowcase } from "./rep-showcase.js";
import { REP_DAYS, isRep, isRepDevice, repEnds, repUrl } from "./rep-link.js";

const PREVIEW_HOURS = 72;
const PROSPECT_DAYS = 21;          // prospect-email previews (demo-menu.js), same as the website ones
const PER_DAY = 30;
const REP_PER_DAY = 40;
// Owner sandbox (owner, Nov 12, 2026: "turn off free preview limitations in test mode"): a create call from a browser
// with the sandbox switch on (site-nav.js) skips the per-email, per-network and daily public limits, so he can
// make previews over and over while testing. The switch is only a browser setting, so SANDBOX_PER_DAY caps what
// anyone who finds it could cost, and sandbox previews never use up the public daily allowance.
const SANDBOX_PER_DAY = 40;
const PER_NETWORK_DAY = 2;
const EMAIL_DAYS = 30;
const PER_EMAIL = 3; // free previews per email per EMAIL_DAYS; the same file again reuses the last one
const UPLOAD_MAX_AGE_SECONDS = 2 * 3600;
const HANDOFF_DAYS = 14;
const SITE = "https://menu-made.com";
const MAX_CUSTOMIZE = 30;          // rebuilds per preview (no AI involved, just storage); 30 since item editing (Nov 14, 2026)
const MAX_LOGO_BYTES = 1572864;    // the page carries the logo inline (as the paid menu does), so it stays small
const MENU_TYPES = MENU_FILE_TYPES; // a Word .docx, a PDF or a photo (Word added Nov 25, 2026)
const SCANNER = /bot|crawl|spider|slurp|preview|scanner|proofpoint|mimecast|barracuda|safelinks|urldefense|headless|python|curl|wget|java\/|go-http|facebookexternalhit|slackbot|whatsapp|discord|skypeuripreview|outlook-ios-linkpreview/i;

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
const hoursFromNow = (hours, now) => new Date(now + hours * 3600000).toISOString();
const firstYearCents = () => MENU_PACKAGE_PRICING.setupCents + MENU_PACKAGE_PRICING.hostingFirstYearCents;
// New pricing (owner, Nov 19, 2026): a $149 setup, then MΞNU Plus $19.99/mo, Pro $29 or Max $79 (no setup fee), and
// no free plan. "Make it live" opens the Start page with Plus chosen; Pro and Max are one tap away there. 1999 =
// MΞNU Plus monthly (migration 0065); the Start page and checkout use the catalog price.
const PLUS_MONTH_CENTS = 1999;
const plusLine = () => `from ${dollars(PLUS_MONTH_CENTS)}/mo`;
// No setup fee on any plan (owner, Dec 28, 2026): preview emails, the reminder and the rep showcase say so.
const setupLine = (now = Date.now()) => setupWaiverOn(now)
  ? `no setup fee, just ${plusLine()} with MΞNU Plus (Pro ${dollars(3900)}/mo adds your website, hosted by us, and a tri-fold to-go menu; Max ${dollars(7900)}/mo, and we make your changes)`
  : `${dollars(MENU_PACKAGE_PRICING.setupCents)} setup, then ${plusLine()} with MΞNU Plus (Pro ${dollars(3900)}/mo adds your website, hosted by us, and a tri-fold to-go menu; Max ${dollars(7900)}/mo, no setup fee, and we make your changes)`;
const dollars = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const cleanText = (value, max) => String(value || "").replace(/[\r\n\x00]/g, " ").trim().slice(0, max);
// Holiday previews (occasion "christmas" or "newyear") go to the Holiday Menu checkout instead.
// both: the buyer picked "Both: $89" in the holiday picker (owner, Nov 12, 2026); the Start page ticks the other holiday.
const startUrl = (token, occasion = null, both = false) => isOccasion(occasion) ? `${SITE}/contact.html?service=holiday&preview=${token}${both ? "&both=1" : ""}` : `${SITE}/contact.html?service=menu&plan=MENU_PLUS&preview=${token}`;
const holidayPrice = () => holidayDollars(holidayFirstCents());
const bothPrice = () => holidayDollars(holidayFirstCents() + HOLIDAY_PRICING.secondCents);
// prepaid: this holiday was already covered by an order for both holidays (owner, Nov 12, 2026: the second menu
// "shouldn't [cost $59] because it's already paid for"), so nothing here names a price.
// Owner, Nov 12, 2026: not "Make it live: $59" but "a button that says complete dual order or something to that effect".
const PREPAID_LABEL = "Complete your order: already paid";
const makeLiveLabel = (occasion, both = false, prepaid = false) => isOccasion(occasion) ? (prepaid ? PREPAID_LABEL : both ? `Make it live: ${bothPrice()} for both holidays` : `Make it live: ${holidayPrice()} for ${OCCASION_NAMES[occasion]}`) : `Make it live: ${plusLine()}`;
const homePage = (occasion) => isOccasion(occasion) ? `${SITE}/holiday-menu` : `${SITE}/online-menu`;
const viewUrl = (token) => `${SITE}/api/menu-preview/view/${token}`;
const designUrl = (token, key) => `${SITE}/api/menu-preview/view/${token}/${key}`;
const chooseUrl = (token, key) => `${SITE}/api/menu-preview/choose/${token}/${key}`;
const hexOk = (v) => /^#[0-9a-f]{6}$/.test(String(v || ""));
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The paid product's own page design, plus the generator bar, a watermark on every screen, and no printing.
// index: which of MENU_DESIGNS is on screen; custom: what Customize set (for the popup's "now using" line).
// prospect: a private preview built for a prospect email (demo-menu.js), which lasts PROSPECT_DAYS, not PREVIEW_HOURS.
function publicPreviewPage(menuHtml, token, { index = 0, custom = {}, business = "", prospect = false, occasion = null, both = false, prepaid = false, menu = null, shown = null } = {}) {
  // The menu as read (or as the buyer last edited it), for Customize's "Items and prices"; "<" escaped so no text can
  // close the script element it sits in.
  const itemsJson = JSON.stringify({ sections: menu?.sections || [], notes: menu?.notes || "" }).replace(/</g, "\\u003c");
  const list = designsFor(occasion);
  // shown: a design no longer in the list (RETIRED_DESIGNS) that this buyer picked before; the next one is the first.
  const d = (shown && !list.includes(shown) ? shown : list[index]) || list[0];
  const next = list[(list.indexOf(d) + 1) % list.length];
  const mark = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><text x="130" y="90" text-anchor="middle" transform="rotate(-24 130 80)" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#071f2c" fill-opacity=".13">PREVIEW · NOT LIVE</text></svg>`);
  const brand = hexOk(custom.color) ? custom.color : "";
  const have = [custom.logo ? "your logo" : "", custom.name ? "your name" : "", custom.hide_name ? "the name hidden" : "", brand ? "your color" : "", custom.subtitle ? "your line under the name" : ""].filter(Boolean);
  const bar = `<aside class="mm-preview" role="note" aria-label="Menu generator">
  <p><strong>${list.includes(d) ? `Design ${list.indexOf(d) + 1} of ${list.length}` : "Your design"}: ${escapeHtml(d.label)}${OCCASION_NAMES[d.occasion] ? ` (${escapeHtml(OCCASION_NAMES[d.occasion])})` : ""}</strong><span> · ${escapeHtml(d.blurb)}. ${prospect ? `A private preview made for you by Menu-made: no QR code, ends in ${PROSPECT_DAYS} days.` : `Free preview: no QR code, ends in ${PREVIEW_HOURS / 24} days.`}</span></p>
  <a class="mm-gen-next" href="${escapeHtml(designUrl(token, next.key))}">Generate menu</a>
  <button type="button" class="mm-gen-own" onclick="var x = document.getElementById('mm-own'); x.showModal ? x.showModal() : x.setAttribute('open', '')">Customize</button>
  <a class="mm-gen-pick" href="${escapeHtml(chooseUrl(token, d.key))}">${escapeHtml(isOccasion(occasion) ? (prepaid ? PREPAID_LABEL : both ? `Make it live: ${bothPrice()} for both` : `Make it live: ${holidayPrice()}`) : makeLiveLabel(null))}</a>
  <dialog class="mm-own" id="mm-own" aria-labelledby="mm-own-title" onclick="if (event.target === this) this.close()"><div class="mm-own-box">
  <div class="mm-own-head"><h2 id="mm-own-title">Customize your menu</h2><button type="button" class="mm-own-x" aria-label="Close" onclick="this.closest('dialog').close()">&times;</button></div>
  <form method="post" enctype="multipart/form-data" action="/api/menu-preview/customize/${token}" onsubmit="var b = this.parentNode; b.querySelector('.mm-own-busy').hidden = false; this.hidden = true;">
  <input type="hidden" name="design" value="${escapeHtml(d.key)}">
  <p class="mm-own-now">${have.length ? `Using ${escapeHtml(have.join(", "))}. A new logo replaces the old one.` : `Add your logo and color. All ${list.length} designs update.`}</p>
  <label>Logo <small>(PNG, JPG or WebP, up to 1.5 MB)</small><input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
  <input type="hidden" name="logo_info" value="">
  <label>Logo background <small>(Automatic picks one per design so the logo stands out)</small><select name="logo_bg">${[["auto", "Automatic"], ["none", "None"], ["light", "Light badge"], ["dark", "Dark badge"], ["accent", "Highlight color badge"]].map(([v, t]) => `<option value="${v}"${(custom.logo_bg || "auto") === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
  <label>Business name <small>(as it shows on the menu)</small><input name="business_name" maxlength="80" value="${escapeHtml(custom.name || business || "")}"></label>
  <label class="mm-own-check"><input type="checkbox" name="hide_name" value="1"${custom.hide_name ? " checked" : ""}> Hide the name (my logo already shows it)</label>
  <label class="mm-own-color">Highlight color <input type="color" name="brand" value="${brand || "#00a7b5"}"></label>
  <label class="mm-own-check"><input type="checkbox" name="use_brand" value="1"${brand ? " checked" : ""}> Use it for lines, borders and accents</label>
  <label>Line under your name <small>(e.g. Dinner Menu, Est. 1998)</small><input name="subtitle" maxlength="60" value="${escapeHtml(custom.subtitle || (isOccasion(occasion) ? `${OCCASION_NAMES[occasion]} Menu` : "Menu"))}"></label>
  <details class="mm-own-items"><summary>Items, prices and diet marks <small>(fix anything we read wrong, change a price, mark vegan, gluten-free and more)</small></summary><div class="mm-items" id="mm-items"></div></details>
  <input type="hidden" name="menu_json" value="">
  <label class="mm-own-check"><input type="checkbox" name="allergens_checked" value="1"${checkedDate(menu?.allergens_checked) ? " checked" : ""}> <span>I've checked the allergen marks on every item<br><small>Turns on the allergy filter and allergen chart for guests.</small></span></label>
  <button type="submit">Update all ${list.length} designs</button>
  </form>
  <script type="application/json" id="mm-items-data">${itemsJson}</script>
  <div class="mm-own-busy" role="status" aria-live="polite" hidden><span class="mm-spin" aria-hidden="true"></span><p><strong>Updating your menu…</strong></p><p>This takes a few seconds; the page reloads by itself.</p></div>
  </div></dialog>
</aside>
<script>
// Measures a chosen logo here in the browser (nothing extra is uploaded): see-through parts, average brightness,
// how much of its outline box is ink, and whether it is a solid box. design.js logoTreatment uses it.
(function () {
  var input = document.querySelector('#mm-own input[name=logo]'); if (!input) return;
  input.addEventListener("change", function () {
    var out = input.form.elements.logo_info; out.value = "";
    var file = input.files && input.files[0]; if (!file || !window.createImageBitmap) return;
    createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, 160 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      var c = document.createElement("canvas"); c.width = w; c.height = h; var x = c.getContext("2d"); x.drawImage(bmp, 0, 0, w, h);
      var d = x.getImageData(0, 0, w, h).data, lin = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      var ink = 0, clear = 0, sum = 0, edge = 0, edgeSolid = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (var y = 0; y < h; y++) for (var i = 0; i < w; i++) {
        var p = (y * w + i) * 4, a = d[p + 3];
        if (y === 0 || y === h - 1 || i === 0 || i === w - 1) { edge++; if (a > 200) edgeSolid++; }
        if (a < 16) { clear++; continue; }
        if (a > 128) { ink++; sum += 0.2126 * lin(d[p]) + 0.7152 * lin(d[p + 1]) + 0.0722 * lin(d[p + 2]); if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      var box = (x1 - x0 + 1) * (y1 - y0 + 1);
      out.value = "t=" + (clear / (w * h) > 0.05 ? 1 : 0) + ";l=" + (ink ? (sum / ink).toFixed(3) : "0.5") + ";c=" + (box > 0 ? (ink / box).toFixed(2) : "1") + ";b=" + (edge && edgeSolid / edge > 0.9 ? 1 : 0);
    }).catch(function () {});
  });
})();
// Items and prices (Nov 14, 2026): an editor drawn from the menu's JSON when the section is opened; on submit the
// edited menu goes along as menu_json. Not opened = not sent, so the stored menu stays exactly as it is.
(function () {
  var box = document.getElementById("mm-items"), src = document.getElementById("mm-items-data"); if (!box || !src) return;
  var menu = null, form = box.closest("form");
  function el(t, c, txt) { var n = document.createElement(t); if (c) n.className = c; if (txt) n.textContent = txt; return n; }
  function input(label, value, max, onIn, area) {
    var l = el("label", "mm-it-f"); l.appendChild(el("span", null, label));
    var i = el(area ? "textarea" : "input"); if (!area) i.type = "text"; else i.rows = 2; i.maxLength = max; i.value = value || "";
    i.addEventListener("input", function () { onIn(i.value); }); l.appendChild(i); return l;
  }
  function btn(txt, c, fn) { var b = el("button", c, txt); b.type = "button"; b.addEventListener("click", fn); return b; }
  // Diet and allergen marks (owner, Nov 18, 2026: none in Customize): the same marks as the account menu editor,
  // shown beside the item with a key on every design (producers/menu-qr/dietary.js).
  var MARKS = [["V", "Vegetarian"], ["VG", "Vegan"], ["GF", "Gluten-free"], ["DF", "Dairy-free"], ["HOT", "Spicy"], ["MI", "Contains milk"], ["EG", "Contains eggs"], ["FI", "Contains fish"], ["SH", "Contains shellfish"], ["TN", "Contains tree nuts"], ["PN", "Contains peanuts"], ["WH", "Contains wheat"], ["SO", "Contains soy"], ["SE", "Contains sesame"], ["N", "Contains nuts"]];
  function marks(it) {
    var wrap = el("fieldset", "mm-it-marks"); wrap.appendChild(el("legend", null, "Diet and allergen marks"));
    MARKS.forEach(function (m) {
      var l = el("label", "mm-it-mark"), b = el("input"); b.type = "checkbox"; b.checked = (it.tags || []).indexOf(m[0]) >= 0;
      b.addEventListener("change", function () {
        var on = (it.tags || []).filter(function (c) { return c !== m[0]; }); if (b.checked) on.push(m[0]);
        it.tags = MARKS.map(function (x) { return x[0]; }).filter(function (c) { return on.indexOf(c) >= 0; });
      });
      l.appendChild(b); l.appendChild(document.createTextNode(" " + m[1])); wrap.appendChild(l);
    });
    return wrap;
  }
  function draw() {
    box.textContent = "";
    menu.sections.forEach(function (s, si) {
      var sec = el("div", "mm-it-sec");
      sec.appendChild(input("Section", s.name, 120, function (v) { s.name = v; }));
      s.items.forEach(function (it, ii) {
        var row = el("div", "mm-it-row");
        var top = el("div", "mm-it-top");
        top.appendChild(input("Item", it.name, 200, function (v) { it.name = v; }));
        top.appendChild(input("Price", it.price, 80, function (v) { it.price = v; }));
        row.appendChild(top);
        row.appendChild(input("Description", it.description, 600, function (v) { it.description = v; }, true));
        row.appendChild(marks(it));
        row.appendChild(btn("Remove item", "mm-it-x", function () { s.items.splice(ii, 1); draw(); }));
        sec.appendChild(row);
      });
      sec.appendChild(btn("Add an item", "mm-it-add", function () { s.items.push({ name: "", description: "", price: "" }); draw(); }));
      box.appendChild(sec);
    });
    box.appendChild(btn("Add a section", "mm-it-add", function () { menu.sections.push({ name: "", items: [{ name: "", description: "", price: "" }] }); draw(); }));
  }
  box.parentNode.addEventListener("toggle", function () {
    if (menu || !box.parentNode.open) return;
    try { menu = JSON.parse(src.textContent); } catch (e) { menu = { sections: [], notes: "" }; }
    draw();
  });
  form.addEventListener("submit", function () { if (menu) form.elements.menu_json.value = JSON.stringify(menu); });
})();
window.addEventListener("pageshow", function () { var b = document.querySelector(".mm-own-box"); if (!b) return; b.querySelector("form").hidden = false; b.querySelector(".mm-own-busy").hidden = true; });</script>`;
  const style = `<style>
  body { padding-bottom: 170px; }
  body::after { content: ""; position: fixed; inset: 0; z-index: 4; pointer-events: none; background-image: url("data:image/svg+xml,${mark}"); }
  .mm-preview { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 14px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: #071f2c; color: #e8f6f7; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 -4px 18px rgba(0,0,0,.25); text-align: left; }
  .mm-preview p { margin: 0; max-width: 520px; }
  .mm-preview a, .mm-gen-own { flex: none; padding: 12px 18px; border: 0; border-radius: 8px; font: 700 15px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-decoration: none; cursor: pointer; text-transform: none; letter-spacing: 0; }
  .mm-gen-next, .mm-gen-own { background: #ffffff1f; color: #fff; box-shadow: inset 0 0 0 2px #ffffff66; } .mm-gen-pick { background: #00a7b5; color: #fff; }
  .mm-gen-next { background: #00838f; box-shadow: none; }   /* a step less bright than Make it live (owner, Dec 27, 2026) */
  .mm-own { width: min(460px, calc(100vw - 32px)); max-height: calc(100vh - 48px); overflow: auto; margin: auto; padding: 0; border: 0; border-radius: 14px; background: #071f2c; color: #e8f6f7; box-shadow: 0 24px 60px rgba(0,0,0,.45); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: left; }
  .mm-own::backdrop { background: rgba(4,16,24,.62); } .mm-own[open]:not(:modal) { position: fixed; inset: 0; z-index: 50; }
  .mm-own-box { padding: 18px 20px 20px; } .mm-own-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
  .mm-own h2 { margin: 0; padding: 0; border: 0; font: 700 20px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #fff; text-transform: none; letter-spacing: 0; text-align: left; } .mm-own h2::after { content: none; }
  .mm-own .mm-own-x { padding: 2px 10px; border: 0; background: none; color: #e8f6f7; font-size: 26px; line-height: 1; }
  .mm-own form { display: grid; gap: 14px; } .mm-own label { display: grid; gap: 4px; font-weight: 600; } .mm-own small { font-weight: 400; opacity: .8; }
  .mm-own select { font: 15px/1.4 system-ui, sans-serif; padding: 9px 10px; border: 1px solid #ffffff4d; border-radius: 8px; background: #0d2a38; color: #e8f6f7; }
  .mm-own input[name=subtitle], .mm-own input[name=business_name] { width: 100%; font: 15px/1.4 system-ui, sans-serif; padding: 10px 12px; border: 1px solid #ffffff4d; border-radius: 8px; background: #0d2a38; color: #e8f6f7; }
  .mm-own input[type=file]::file-selector-button { margin-right: 12px; padding: 10px 18px; border: 0; border-radius: 8px; background: #00a7b5; color: #fff; font: 700 15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; } .mm-own input[type=file]::file-selector-button:hover { background: #00bccb; }
  .mm-own input[type=file] { color: #e8f6f7; max-width: 100%; } .mm-own .mm-own-color, .mm-own .mm-own-check { display: flex; align-items: center; gap: 10px; } .mm-own input[type=color] { width: 52px; height: 36px; border: 0; padding: 0; background: none; }
  .mm-own p { margin: 0; color: #e8f6f7; } .mm-own button { padding: 12px 18px; border: 0; border-radius: 8px; background: #00a7b5; color: #fff; font: 700 15px system-ui, sans-serif; cursor: pointer; }
  .mm-own-items { border-top: 1px solid #ffffff33; padding-top: 10px; } .mm-own-items summary { cursor: pointer; font-weight: 700; padding: 6px 0; }
  .mm-it-marks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0; padding: 6px 0 0; border: 0; } .mm-it-marks legend { padding: 0 0 4px; font-size: 13px; opacity: .85; } .mm-it-mark { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; }
  .mm-items { display: grid; gap: 12px; margin-top: 8px; } .mm-it-sec { display: grid; gap: 8px; padding: 10px; border: 1px solid #ffffff33; border-radius: 10px; }
  .mm-it-row { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid #ffffff22; } .mm-it-top { display: grid; grid-template-columns: 1fr 96px; gap: 8px; }
  .mm-it-f { display: grid; gap: 3px; font-size: 13px; } .mm-it-f input, .mm-it-f textarea { width: 100%; box-sizing: border-box; font: 15px/1.4 system-ui, sans-serif; padding: 8px 10px; border: 1px solid #ffffff4d; border-radius: 8px; background: #0d2a38; color: #e8f6f7; }
  .mm-own .mm-it-x, .mm-own .mm-it-add { justify-self: start; padding: 8px 12px; background: transparent; box-shadow: inset 0 0 0 1px #ffffff66; font-size: 13px; } .mm-own .mm-it-x { color: #ffb4b4; }
  .mm-own-busy { display: grid; justify-items: center; gap: 10px; padding: 28px 8px 12px; text-align: center; } .mm-own-busy[hidden], .mm-own form[hidden] { display: none; }
  .mm-spin { width: 52px; height: 52px; border: 5px solid #ffffff2e; border-top-color: #00a7b5; border-radius: 50%; animation: mm-spin .9s linear infinite; } @keyframes mm-spin { to { transform: rotate(360deg); } }
  @media (max-width: 600px) { .mm-preview p span { display: none; } .mm-preview a, .mm-gen-own { padding: 10px 12px; font-size: 14px; } }
  @media print { body > * { display: none !important; } body::before { content: "This is a preview from menu-made.com and can't be printed. Make it live to get your menu and QR code."; display: block; padding: 40px; font: 18px system-ui, sans-serif; } }
</style>`;
  return menuHtml
    // Function replacers: the bar holds a price like "$144", and "$1" in a replacement string means "group 1".
    .replace("</head>", () => `<meta name="robots" content="noindex,nofollow">\n${style}\n</head>`)
    .replace(/<body([^>]*)>/, (match, attrs) => `<body${attrs}>\n${bar}`);
}

// One design of the stored read. data: { business, menu, colors, custom: { logo, color, subtitle } }.
function renderMenuDesign(data, key, logoDataUri = null) {
  const design = menuDesignFor(key) || MENU_DESIGNS[0];
  const custom = data.custom || {};
  const brand = hexOk(custom.color) ? custom.color : "";
  return buildDesignedMenuHtml({
    businessName: custom.name || data.business,
    hideName: custom.hide_name === true,
    // The buyer's own design keeps the colors read from their menu; a Customize color only changes highlights.
    brandColors: design.key === "yours" ? data.colors || "" : "",
    highlight: brand,
    menu: data.menu,
    logoDataUri,
    style: designStyle(design.key, data.menu),
    subtitle: custom.subtitle || (isOccasion(data.occasion) ? `${OCCASION_NAMES[data.occasion]} Menu` : undefined),
    logo: { info: custom.logo_info || null, mode: custom.logo_bg || "auto" }
  });
}

async function loadPreviewLogo(env, token, custom) {
  if (!custom?.logo?.mime || !/^image\/(png|jpeg|webp)$/.test(custom.logo.mime)) return null;
  const object = await env.ASSETS.get(`menu-previews/${token}/logo`);
  if (!object) return null;
  return `data:${custom.logo.mime};base64,${bytesToBase64(new Uint8Array(await object.arrayBuffer()))}`;
}

// Stores data.json and every design's page (already wrapped as a preview).
async function storeMenuDesigns(env, token, data) {
  const logo = await loadPreviewLogo(env, token, data.custom);
  const occasion = isOccasion(data.occasion) ? data.occasion : null;
  for (const [index, design] of designsFor(occasion).entries()) {
    const page = publicPreviewPage(renderMenuDesign(data, design.key, logo), token, { index, custom: data.custom || {}, business: data.business, prospect: data.prospect === true, occasion, both: data.both === true, prepaid: data.prepaid === true, menu: data.menu });
    await r2Put(env.ASSETS, `menu-previews/${token}/${design.key}.html`, page, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  }
  await r2Put(env.ASSETS, `menu-previews/${token}/data.json`, JSON.stringify(data), { httpMetadata: { contentType: "application/json" } });
}

// A design no longer offered (Dec 30, 2026), on a preview whose buyer opened or picked it before: drawn from data.json each
// time, so Customize still reaches it. Null when it is in the list, or the menu isn't stored.
async function retiredDesignPage(env, token, key, occasion) {
  const design = menuDesignFor(key);
  if (!design || design.occasion || isOccasion(occasion) || designsFor(null).includes(design)) return null;
  const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
  if (!data?.menu) return null;
  return publicPreviewPage(renderMenuDesign(data, key, await loadPreviewLogo(env, token, data.custom)), token, { shown: design, custom: data.custom || {}, business: data.business, prospect: data.prospect === true, menu: data.menu });
}

function plainPage(status, title, body) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#edf3f5;color:#26434f;"><main style="max-width:560px;margin:48px auto;padding:28px;background:#fff;border:1px solid #dce8ec;">
<h1 style="margin:0 0 12px;font-size:22px;color:#071f2c;">${escapeHtml(title)}</h1><p>${body}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

// Two uploads are the same menu when the file has the same name, size and type (each upload is stored separately).
async function sameMenuFile(env, requestId, doc) {
  const row = await env.DB.prepare(`SELECT payload FROM mm_booking_requests WHERE id = ?`).bind(requestId).first();
  const before = parseJsonOrNull(row?.payload)?.document;
  return !!before && before.name === doc.name && Number(before.size) === Number(doc.size) && String(before.contentType).toLowerCase() === String(doc.contentType).toLowerCase();
}

async function count(env, sql, ...args) {
  return Number((await env.DB.prepare(sql).bind(...args).first())?.n || 0);
}

async function handlePreviewCreate(request, env, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } });
  if (!env.DB || !env.ASSETS) return json({ ok: false, error: "Previews aren't available right now. Please try again later." }, 503);
  const body = await request.json().catch(() => null);
  const occasion = isOccasion(body?.occasion) ? body.occasion : null;
  if (occasion && !holidayOnSale(occasion, now)) return json({ ok: false, error: `${OCCASION_NAMES[occasion]} menus are finished for this year.` }, 410);
  if (await pausedForSale(env, [occasion ? "HOLIDAY_MENU" : "ONLINE_MENU_QR"]).catch(() => null)) return json({ ok: false, error: `${occasion ? "Holiday Menu" : "Online Menu + QR"} is paused right now, so previews are too.` }, 409);
  const requestId = String(body?.request_id || "").toLowerCase();
  const email = cleanText(body?.email, 150).toLowerCase();
  const business = cleanText(body?.business, 150);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !business) {
    return json({ ok: false, error: "Add your business name, email and menu file." }, 400);
  }
  const upload = await env.DB.prepare(`SELECT id, payload, ip_hash, created_at FROM mm_booking_requests WHERE id = ?`).bind(requestId).first();
  const data = parseJsonOrNull(upload?.payload);
  const doc = data?.document;
  if (!upload || data?.purpose !== "checkout" || String(data.email || "").toLowerCase() !== email || !doc?.storageKey) {
    return json({ ok: false, error: "We couldn't find your menu file. Please choose it again." }, 404);
  }
  if (Math.floor(now / 1000) - Number(upload.created_at || 0) > UPLOAD_MAX_AGE_SECONDS) return json({ ok: false, error: "That upload is too old. Please choose your menu file again." }, 410);
  if (!MENU_TYPES.has(String(doc.contentType || "").toLowerCase())) return json({ ok: false, error: "Previews work from a Word document (.docx), a PDF or a photo (PNG, JPEG or WebP) of your menu." }, 415);

  // "Both: $89" in the holiday picker: this preview is one of two holiday menus, so its buttons say so.
  // Already covered by this email's order for both holidays: the preview says so instead of naming a price.
  const prepaid = Boolean(occasion) && (await holidayQuote(env, email, occasion, { now }).catch(() => null))?.prepaid === true;
  const both = !prepaid && Boolean(occasion) && body?.both === true && holidayOnSale(otherOccasion(occasion), now);
  const t = new Date(now).toISOString();
  const dayAgo = new Date(now - 86400000).toISOString();
  const rep = await isRep(env, body?.rep);
  if (rep && await count(env, `SELECT COUNT(*) AS n FROM menu_previews WHERE campaign = 'rep' AND created_at > ?`, dayAgo) >= REP_PER_DAY) {
    return json({ ok: false, error: `Rep mode has made ${REP_PER_DAY} previews today, its daily limit.` }, 429);
  }
  // Test mode needs the owner pass (Nov 13, 2026), not just the browser flag.
  const sandbox = !rep && body?.sandbox === true && await sandboxPass(env, body?.sandbox_token);
  if (sandbox && await count(env, `SELECT COUNT(*) AS n FROM menu_previews WHERE campaign = 'sandbox' AND created_at > ?`, dayAgo) >= SANDBOX_PER_DAY) {
    return json({ ok: false, error: `Test mode has made ${SANDBOX_PER_DAY} previews today, its daily limit.` }, 429);
  }
  if (!rep && !sandbox) {
  const since = new Date(now - EMAIL_DAYS * 86400000).toISOString();
  const existing = await env.DB.prepare(`SELECT token, request_id, business, status, expires_at, occasion FROM menu_previews WHERE email = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1`)
    .bind(email, since).first();
  if (existing) {
    if (existing.status === "BUILDING") return json({ ok: false, error: "Your preview is still being made. Give it a minute." }, 409);
    // The same file and name again gets the preview already made. A different menu file (or name) gets a new one,
    // up to PER_EMAIL a month (owner, Nov 5, 2026: re-uploading a different menu kept showing the first preview).
    const same = existing.status === "READY" && existing.business === business && (existing.occasion || null) === occasion && await sameMenuFile(env, existing.request_id, doc);
    if (same && existing.expires_at > t && (existing.occasion || null) === occasion) return json({ ok: true, url: viewUrl(existing.token), token: existing.token, reused: true });
    const made = await count(env, `SELECT COUNT(*) AS n FROM menu_previews WHERE email = ? AND status = 'READY' AND created_at > ?`, email, since);
    if (same || made >= PER_EMAIL) {
      const latest = await env.DB.prepare(`SELECT token FROM menu_previews WHERE email = ? AND status = 'READY' AND created_at > ? ORDER BY created_at DESC LIMIT 1`).bind(email, since).first();
      return json({ ok: false, used: true, error: same
        ? "You've already had a free preview of this menu. Start your order and we'll build your menu from your file."
        : `You've made ${made} free previews with this email this month. Start your order and we'll build your menu from your file.`, start: startUrl(latest?.token || existing.token, occasion) }, 409);
    }
  }
  if (await count(env, `SELECT COUNT(*) AS n FROM menu_previews WHERE ip_hash = ? AND created_at > ?`, upload.ip_hash || "", dayAgo) >= PER_NETWORK_DAY) {
    return json({ ok: false, error: "This connection has made its free previews for today. Please try again tomorrow." }, 429);
  }
  if (await count(env, `SELECT COUNT(*) AS n FROM menu_previews WHERE created_at > ? AND COALESCE(campaign, '') NOT IN ('prospect', 'sandbox')`, dayAgo) >= PER_DAY) {
    return json({ ok: false, error: "We've made all of today's free previews. Please try again tomorrow, or start your order now." }, 429);
  }
  }
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "Previews aren't available right now. Please try again later." }, 503);

  const token = newToken();
  const tracking = body?.tracking && typeof body.tracking === "object" ? body.tracking : {};
  const campaign = rep ? "rep" : sandbox ? "sandbox" : cleanText(tracking.campaign, 100) || null;
  const started = Date.now();
  // Claim the slot first, so two quick submits can't both start a build.
  await env.DB.prepare(`INSERT INTO menu_previews (token, request_id, email, business, ip_hash, campaign, status, created_at, expires_at, occasion) VALUES (?, ?, ?, ?, ?, ?, 'BUILDING', ?, ?, ?)`)
    .bind(token, requestId, email, business, upload.ip_hash || "", campaign, t, hoursFromNow(rep ? REP_DAYS * 24 : PREVIEW_HOURS, now), occasion).run();
  try {
    const object = await r2Get(env.ASSETS, doc.storageKey);
    if (!object) throw new Error("menu file is not stored");
    const bytes = new Uint8Array(await object.arrayBuffer());
    const mime = String(doc.contentType).toLowerCase();
    const block = await menuFileBlock(bytes, mime);
    const read = await readMenuWithClaude(block, env);
    await storeMenuDesigns(env, token, { business, menu: read.menu, colors: menuColors(read.menu), custom: {}, customized: 0, ...(occasion ? { occasion } : {}), ...(both ? { both: true } : {}), ...(prepaid ? { prepaid: true } : {}) });
    await env.DB.prepare(`UPDATE menu_previews SET status = 'READY', item_count = ? WHERE token = ?`).bind(read.extraction?.item_count ?? null, token).run();
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    // A failed read doesn't use up the buyer's preview: the row is marked FAILED, which the email check ignores.
    await env.DB.prepare(`UPDATE menu_previews SET status = 'FAILED', error = ?, expires_at = ? WHERE token = ?`).bind(reason, t, token).run();
    return json({ ok: false, error: "We couldn't read that menu file. Try a clearer PDF or photo, or start your order and we'll handle it." }, 422);
  }
  const url = viewUrl(token);
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`Menu preview ${rep ? "(rep) " : ""}made in ${seconds}s`);
  const holiday = occasion ? OCCASION_NAMES[occasion] : null;
  const designCount = designsFor(occasion).length;
  await sendTransactionalEmail(env, {
    to: email,
    subject: holiday ? `Your ${holiday} menu preview` : "Your free menu preview",
    html: brandedEmailHtml({
      preheader: holiday ? `Your ${holiday} menu in ${designCount} holiday designs.` : "See your menu as guests will on their phones.",
      eyebrow: holiday ? "HOLIDAY MENU" : "ONLINE MENU + QR",
      heading: holiday ? `Here's ${business}'s ${holiday} menu on a phone` : `Here's ${business}'s menu on a phone`,
      paragraphs: [
        `Open it on your phone: <a href="${escapeHtml(url)}">see your menu preview</a>. It's only a preview, with no QR code, and it ends in ${rep ? REP_DAYS : PREVIEW_HOURS / 24} days.`,
        `Tap <strong>Generate menu</strong> to see it in ${designCount} ${holiday ? "holiday " : ""}designs, and <strong>Customize</strong> to add your logo and color.`,
        holiday
          ? `Like it? <a href="${escapeHtml(startUrl(token, occasion, both))}">${prepaid ? "Complete your order: it is already paid for" : `Make it live for ${both ? `${bothPrice()} for both holidays` : holidayPrice()}`}</a>: its own link and QR code, a print-ready PDF and a table tent, live through the holiday. Your menu file is already attached, so checkout takes a minute.`
          : `Like it? <a href="${escapeHtml(startUrl(token))}">Make it live</a>: ${escapeHtml(setupLine())}. Your link and QR code, the print menu and TV menu, in any design. Your menu file is already attached, so checkout takes a minute.`
      ]
    }),
    text: holiday
      ? `Your ${holiday} menu preview: ${url}\nIt ends in ${rep ? REP_DAYS : PREVIEW_HOURS / 24} days and has no QR code.\nMake it live (${prepaid ? "already paid" : both ? `${bothPrice()} for both holidays` : holidayPrice()}): ${startUrl(token, occasion, both)}`
      : `Your menu preview: ${url}\nIt ends in ${rep ? REP_DAYS : PREVIEW_HOURS / 24} days and has no QR code.\nMake it live (${setupLine()}): ${startUrl(token)}`,
    idempotencyKey: `menu-preview/${token}`, purpose: "MENU_PREVIEW", templateKey: holiday ? "holiday_menu_preview_v1" : "menu_preview_v1"
  }).catch((error) => console.error("Preview email failed:", error instanceof Error ? error.message : String(error)));
  return json({ ok: true, url, token, seconds, ...(rep ? { start: startUrl(token) } : {}) });
}

// ---------- One reminder before the preview ends (owner, Nov 7, 2026) ----------
// A preview that hasn't become an order gets one email about 2 days in (REMINDER_AFTER_HOURS), sent between 9 am and
// 7 pm Pacific and only while there are at least REMINDER_MIN_LEFT_HOURS left. Never to the owner's own inbox (rep
// previews made without the business's email). Runs from the cron, hourly; once per preview (reminder_sent_at).
const REMINDER_AFTER_HOURS = 46;
const REMINDER_MIN_LEFT_HOURS = 3;
const pacificHour = (ms) => Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Los_Angeles" }).format(new Date(ms)));
const endsText = (iso) => new Date(iso).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

async function runPreviewReminders(env, { now = Date.now(), force = false } = {}) {
  if (!env.DB) return [];
  if (!force && (new Date(now).getUTCMinutes() >= 5 || pacificHour(now) < 9 || pacificHour(now) >= 19)) return [];
  const { results = [] } = await env.DB.prepare(`
      SELECT token, request_id, email, business, expires_at, occasion FROM menu_previews
      WHERE status = 'READY' AND reminder_sent_at IS NULL AND created_at <= ? AND expires_at > ?
        AND COALESCE(campaign, '') <> 'prospect'
      ORDER BY created_at ASC LIMIT 20
    `).bind(new Date(now - REMINDER_AFTER_HOURS * 3600000).toISOString(), new Date(now + REMINDER_MIN_LEFT_HOURS * 3600000).toISOString()).all();
  const owner = String(ownerEmailAddress(env) || "").toLowerCase();
  const sent = [];
  for (const row of results) {
    const mark = () => env.DB.prepare(`UPDATE menu_previews SET reminder_sent_at = ? WHERE token = ?`).bind(new Date(now).toISOString(), row.token).run();
    const email = String(row.email || "").trim().toLowerCase();
    // Already ordered from this menu file: nothing to remind about.
    // instr, not LIKE: D1 refuses a LIKE pattern over 50 bytes and "%Document ref: <id>%" is 52, so this check never
    // found an order and buyers who had already ordered were reminded too (found Nov 13, 2026).
    const ordered = await env.DB.prepare(`SELECT 1 AS x FROM orders WHERE instr(notes, ?) > 0 AND payment_status = 'PAID' LIMIT 1`).bind(`Document ref: ${row.request_id}`).first().catch(() => null);
    if (!email || email === owner || ordered) { await mark(); continue; }
    const url = viewUrl(row.token);
    const ends = endsText(row.expires_at);
    const n = designsFor(row.occasion).length;
    const live = isOccasion(row.occasion) ? `${holidayPrice()}, live through ${OCCASION_NAMES[row.occasion]}` : setupLine();
    // Holiday previews (holiday push, Nov 17, 2026): a sharper reminder. The holiday menu disappears, the price is
    // today's (early bird through Nov 30), and it's free when the buyer starts MΞNU Plus at checkout.
    const result = isOccasion(row.occasion) ? await holidayReminder(env, row, email, { url, ends, n, now }) : await sendTransactionalEmail(env, {
      to: email,
      subject: `Your menu preview ends ${ends}`,
      html: brandedEmailHtml({
        preheader: `${n} designs of your menu, free until ${ends}.`,
        eyebrow: "ONLINE MENU + QR",
        heading: `${row.business}'s menu preview ends soon`,
        paragraphs: [
          `Your free phone menu preview ends <strong>${escapeHtml(ends)}</strong> (Pacific time).`,
          `Haven't picked a design yet? Tap <strong>Generate menu</strong> to see all ${n}, and <strong>Customize</strong> to add your logo and color.`,
          `When one looks right, tap <strong>Make it live</strong> (${live}). It goes live with a QR code for your tables, and your menu file is already attached.`
        ],
        buttons: [{ label: "See my menu designs", url, primary: true }],
        footnote: "This is the only reminder we'll send about this preview."
      }),
      text: `Your menu preview ends ${ends} (Pacific).\nSee all ${n} designs: ${url}\nMake it live (${live}): ${startUrl(row.token, row.occasion)}\nThis is the only reminder about this preview.`,
      idempotencyKey: `menu-preview-reminder/${row.token}`, purpose: "MENU_PREVIEW", templateKey: "menu_preview_reminder_v1"
    }).catch((error) => ({ ok: false, error }));
    if (result?.ok) { await mark(); sent.push(row.token); }
  }
  return sent;
}

async function holidayReminder(env, row, email, { url, ends, n, now }) {
  const name = OCCASION_NAMES[row.occasion];
  const hours = Math.max(1, Math.round((Date.parse(row.expires_at) - now) / 3600000));
  const when = hours <= 30 ? "tomorrow" : `on ${ends}`;
  const prices = holidayPrices(now);
  const priceLine = prices.early_bird
    ? `Make it live for ${holidayDollars(prices.first_cents)} (early-bird price through ${prices.early_bird_ends}, then ${holidayDollars(prices.regular_first_cents)}), or free when you start any MΞNU plan at checkout.`
    : `Make it live for ${holidayDollars(prices.first_cents)}, or free when you start any MΞNU plan at checkout.`;
  const order = startUrl(row.token, row.occasion);
  return sendTransactionalEmail(env, {
    to: email,
    subject: `Your ${name} menu disappears ${when}`,
    html: brandedEmailHtml({
      preheader: `${row.business}'s ${name} menu preview ends ${ends}. Your menu file is already attached.`,
      eyebrow: "HOLIDAY MENU",
      heading: `Your ${name} menu disappears ${when}`,
      paragraphs: [
        `${escapeHtml(row.business)}'s ${name} menu preview ends <strong>${escapeHtml(ends)}</strong> (Pacific time). After that you'd have to upload it again.`,
        `${escapeHtml(priceLine)} It goes live with a QR code for your tables, a print-ready PDF and a table tent, and your menu file is already attached, so checkout takes a minute.`,
        `Order by December 15 and it's online with plenty of time before Christmas.`
      ],
      buttons: [{ label: "Make my holiday menu live", url: order, primary: true }, { label: `See all ${n} designs`, url }],
      footnote: "This is the only reminder we'll send about this preview."
    }),
    text: `Your ${name} menu preview ends ${ends} (Pacific).\n${priceLine}\nMake it live: ${order}\nSee all ${n} designs: ${url}\nThis is the only reminder about this preview.`,
    idempotencyKey: `menu-preview-reminder/${row.token}`, purpose: "MENU_PREVIEW", templateKey: "holiday_preview_reminder_v1"
  }).catch((error) => ({ ok: false, error }));
}

// "Email me the rep link": always to the owner inbox, so asking for it reveals nothing.
async function handleRepLink(request, env) {
  const inbox = ownerEmailAddress(env);
  if (request.method === "GET") {
    return simplePage(200, "Rep mode", `<p>Rep mode lets you photograph a menu on a visit and show the owner their phone menu on the spot. We'll email a link to <strong>${escapeHtml(inbox)}</strong>; open it once on each device you use for visits. It doesn't expire.</p>
<form method="post" action="/api/menu-preview/rep-link"><button type="submit">Email me the rep link</button></form>`);
  }
  const link = await repUrl(env);
  const sent = await sendTransactionalEmail(env, {
    to: inbox,
    subject: "Your rep mode link for on-the-spot menu previews",
    html: brandedEmailHtml({ preheader: "Show a business its own phone menu during a visit.", eyebrow: "OWNER", heading: "Rep mode",
      paragraphs: ["Open this on your phone during a visit. Take a photo of their menu (or upload their PDF), add the business name and, if they want it, their email. About a minute later you can hand them the phone with their menu on it.",
        `No daily limits for you (up to ${REP_PER_DAY} a day), and the preview link is emailed to them, or to you if you leave their email blank. Add the page it opens to your Home Screen so it's always one tap away. The link doesn't expire. Keep it to yourself: anyone who has it gets rep mode. If it ever gets out, it can be canceled and replaced.`],
      buttons: [{ label: "Open rep mode", url: link, primary: true }] }),
    text: `Rep mode (this link doesn't expire, keep it to yourself):\n${link}`,
    idempotencyKey: `rep-link/${Math.floor(Date.now() / 600000)}`, purpose: "OWNER_ACTION", templateKey: "rep_link_v1"
  }).catch((error) => ({ ok: false, error }));
  if (!sent?.ok) return simplePage(502, "The email didn't send", "<p>Please try again in a minute.</p>");
  return simplePage(200, "Check your email", `<p>We sent the rep mode link to <strong>${escapeHtml(inbox)}</strong>.</p>`);
}

async function handlePreviewView(request, env, token, { now = Date.now(), design = null } = {}) {
  const gone = (rep = false) => plainPage(410, "This preview has ended", `${rep ? `It was open for ${REP_DAYS} days.` : `Free previews last ${PREVIEW_HOURS / 24} days.`} To get your menu as a phone page with a QR code, see <a href="${escapeHtml(`${SITE}/online-menu`)}">Online Menu + QR</a>.`);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return gone();
  if (design && !menuDesignFor(design)) return gone();
  const row = await env.DB.prepare(`SELECT token, status, created_at, expires_at, open_count, design, campaign, occasion, email, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || (row.expires_at <= new Date(now).toISOString() && !row.free_project_id)) return gone(row?.campaign === "rep");
  const agent = request.headers.get("User-Agent") || "";
  const counted = request.method === "GET" && agent && !SCANNER.test(agent);
  // The generator's pages; a preview made before the generator has its one page.
  const key = design || (menuDesignFor(row.design) ? row.design : designsFor(row.occasion)[0].key);
  let object = await env.ASSETS.get(`menu-previews/${token}/${key}.html`) || (design ? null : await env.ASSETS.get(`menu-previews/${token}.html`));
  // A design added after this preview was made (Dec 15, 2026: 9 to 12) has no stored page yet: make them all now from
  // data.json (no AI read).
  if (!object && design && designsFor(row.occasion).some((d) => d.key === design)) {
    try {
      const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
      if (data?.menu) {
        await storeMenuDesigns(env, token, data);
        object = await env.ASSETS.get(`menu-previews/${token}/${key}.html`);
      }
    } catch { /* ended, as before */ }
  }
  const retired = await retiredDesignPage(env, token, key, row.occasion).catch(() => null);
  if (!object && !retired) return gone();
  if (counted) {
    const t = new Date(now).toISOString();
    await env.DB.prepare(`UPDATE menu_previews SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?) WHERE token = ?`).bind(t, token).run();
    // Prospect previews: the day-3 follow-up goes to owners who opened theirs.
    if (row.campaign === "prospect") await env.DB.prepare(`UPDATE prospect_demos SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?), last_opened_at = ? WHERE token = ?`).bind(t, t, token).run();
  }
  if (request.method === "HEAD") return new Response(null, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
  // The button's words are stored with the page, so a preview made before its email's order for both holidays (or
  // before this check existed) would still name a price. Checked on every open: when that order covers this
  // holiday, the button says so.
  let page = retired || await object.text();
  // Pages are stored when a preview is made or customized, so previews made before the Customize window's diet and
  // allergen marks (Nov 18, 2026) still hold the old window. On their next open every design is rebuilt once from
  // data.json (no AI read), then served; on any failure the stored page is served as it was.
  // The same when designs were added since: the stored pages say "Design 1 of 9" and skip the new ones.
  // And when the designs were put in a new order or renamed (Dec 16, 2026: Original first): the stored page's
  // "Design 12 of 12: Your printed menu" no longer matches this design's place and name.
  const list = designsFor(row.occasion);
  const place = list.findIndex((d) => d.key === key);
  const stale = /Design \d+ of \d+/.test(page) && place >= 0 && !page.includes(`Design ${place + 1} of ${list.length}: ${escapeHtml(list[place].label)}`);
  if ((page.includes('id="mm-items"') && !page.includes("mm-it-marks")) || stale) {
    try {
      const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
      if (data?.menu) {
        await storeMenuDesigns(env, token, data);
        const fresh = await env.ASSETS.get(`menu-previews/${token}/${key}.html`);
        if (fresh) page = await fresh.text();
      }
    } catch { /* keep the stored page */ }
  }
  if (isOccasion(row.occasion) && page.includes('class="mm-gen-pick"') && (await holidayQuote(env, row.email, row.occasion, { now }).catch(() => null))?.prepaid === true) {
    page = page.replace(/(<a class="mm-gen-pick"[^>]*>)[^<]*(<\/a>)/g, (_, open, close) => `${open}${escapeHtml(PREPAID_LABEL)}${close}`);
  }
  // Free plan (Nov 14, 2026): "Start free: Classic design" beside Make it live on regular menu previews.
  if (!isOccasion(row.occasion)) page = addFreeButton(env, page, row, now);
  // Stored pages keep the label they were made with; regular menus always show today's price (Nov 19, 2026).
  if (!isOccasion(row.occasion)) page = page.replace(/(<a class="mm-gen-pick"[^>]*>)[^<]*(<\/a>)/g, (_, open, close) => `${open}${escapeHtml(makeLiveLabel(null))}${close}`);
  // Rep mode (Nov 19, 2026): "All formats" shows the QR code, table tent, tri-fold, print menu and TV screen on the spot.
  if (row.campaign === "rep") page = repEnds(page, row.expires_at);
  // Only on the rep's own device (owner, Dec 28, 2026): the business opening the same link gets the preview and Customize.
  if (row.campaign === "rep" && await isRepDevice(request, env)) page = addShowcaseButton(page, token, key);
  return new Response(customizeAware(frameAware(stackSizePrices(page))), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
}

// The Menu-made app's generator screen (app-shell/www/hybrid.js): which designs there are, where each one's page is,
// what the three buttons say and what Customize currently holds, so the app draws its own controls and form.
// GET /api/menu-preview/state/<token>. The token is the secret, as for the pages themselves.
async function handlePreviewState(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  const gone = () => json({ ok: false, ended: true, error: `This preview has ended. Free previews last ${PREVIEW_HOURS / 24} days.` }, 410);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return gone();
  const row = await env.DB.prepare(`SELECT token, status, created_at, expires_at, design, campaign, occasion, email, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || (row.expires_at <= new Date(now).toISOString() && !row.free_project_id)) return gone();
  const paidNow = isOccasion(row.occasion) && (await holidayQuote(env, row.email, row.occasion, { now }).catch(() => null))?.prepaid === true;
  const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
  if (!data?.menu) return gone();
  const custom = data.custom || {};
  const brand = hexOk(custom.color) ? custom.color : "";
  const list = designsFor(row.occasion);
  const n = list.length;
  // The buyer's earlier pick stays in the app's list when the design is no longer offered.
  const pick = menuDesignFor(row.design), kept = pick && !pick.occasion && !isOccasion(row.occasion) && !list.includes(pick) ? pick : null;
  return json({
    ok: true, kind: "menu", business: custom.name || data.business || "", ends_at: row.expires_at,
    design: menuDesignFor(row.design) ? row.design : list[0].key,
    ...(isOccasion(row.occasion) ? { occasion: row.occasion } : {}),
    designs: [...list, ...(kept ? [kept] : [])].map((d) => ({ key: d.key, label: d.label, blurb: d.blurb, url: designUrl(token, d.key), choose_url: chooseUrl(token, d.key) })),
    next_label: "Generate menu", choose_label: makeLiveLabel(row.occasion, data?.both === true, paidNow || data?.prepaid === true),
    note: row.campaign === "rep" ? repEnds("Free preview: no QR code, ends in 0 days.", row.expires_at) : `Free preview: no QR code, ends in ${PREVIEW_HOURS / 24} days.`,
    // Free plan (Nov 14, 2026): a third button, POSTed by the app; null on holiday previews.
    free: freeButton(env, row, now),
    customize: {
      url: `${SITE}/api/menu-preview/customize/${token}`, title: "Customize your menu", submit: `Update all ${n} designs`,
      busy: "Updating your menu. This takes a few seconds.", left: Math.max(0, MAX_CUSTOMIZE - Number(data.customized || 0)),
      fields: [
        { name: "logo", type: "file", label: "Logo", hint: custom.logo ? "A new logo replaces the one in use. PNG, JPG or WebP, up to 1.5 MB" : "PNG, JPG or WebP, up to 1.5 MB", accept: "image/png,image/jpeg,image/webp", measure: true, max_bytes: MAX_LOGO_BYTES, ...(custom.logo ? { current: `${SITE}/api/menu-preview/logo/${token}?v=${Number(data.customized || 0)}`, remove: "remove_logo" } : {}) },
        { name: "logo_bg", type: "select", label: "Logo background", hint: "Automatic picks one per design so the logo stands out", value: custom.logo_bg || "auto", options: [["auto", "Automatic"], ["none", "None"], ["light", "Light badge"], ["dark", "Dark badge"], ["accent", "Highlight color badge"]] },
        { name: "business_name", type: "text", label: "Business name", hint: "As it shows on the menu", max: 80, value: custom.name || data.business || "" },
        { name: "hide_name", type: "checkbox", label: "Hide the name (my logo already shows it)", value: custom.hide_name === true },
        { name: "brand", type: "color", label: "Highlight color", value: brand || "#00a7b5" },
        { name: "use_brand", type: "checkbox", label: "Use it for lines, borders and accents", value: Boolean(brand) },
        { name: "subtitle", type: "text", label: "Line under your name", hint: "For example Dinner Menu, Est. 1998", max: 60, value: custom.subtitle || (isOccasion(row.occasion) ? `${OCCASION_NAMES[row.occasion]} Menu` : "Menu") },
        // The owner's allergen check (Dec 1, 2026): ticked, every design shows guests the allergy filter and chart.
        { name: "allergens_checked", type: "checkbox", label: "I've checked the allergen marks on every item (turns on the allergy filter and allergen chart)", value: Boolean(checkedDate(data.menu?.allergens_checked)) },
        // Items and prices (Nov 14, 2026), only for app builds that draw this kind of field (they ask with ?edit=1);
        // an older app would show it as a text box.
        ...(/[?&]edit=1(&|$)/.test(String(request?.url || "")) ? [{ name: "menu_json", type: "menu", label: "Items, prices and diet marks",
          hint: "Fix anything we read wrong, change a price, or mark items vegan, gluten-free and more. Every design updates.", value: { sections: data.menu.sections || [], notes: data.menu.notes || "" } }] : [])
      ]
    }
  });
}

// The logo in use, for the app's Customize form (the menu page itself carries it inline). GET /api/menu-preview/logo/<token>.
async function handlePreviewLogo(env, token, { now = Date.now() } = {}) {
  const none = () => new Response("Not found", { status: 404 });
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return none();
  const row = await env.DB.prepare(`SELECT status, expires_at, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || (row.expires_at <= new Date(now).toISOString() && !row.free_project_id)) return none();
  const custom = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text())?.custom;
  const object = custom?.logo && /^image\/(png|jpeg|webp)$/.test(custom.logo.mime) ? await env.ASSETS.get(`menu-previews/${token}/logo`) : null;
  if (!object) return none();
  return new Response(object.body, { status: 200, headers: { "Content-Type": custom.logo.mime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" } });
}

// "Customize": a logo (stored beside the preview), a brand color and the line under the name, applied to every
// design from the stored read (no AI call); back to the design the buyer was on.
async function handlePreviewCustomize(request, env, token, { now = Date.now() } = {}) {
  if (request.method === "OPTIONS") return preflight();
  // ?draft=1: the Customize panel's live view (owner, Dec 27, 2026). The design on screen is drawn with the form's
  // values and sent back; nothing is stored or counted. The logo is a stand-in address the page fills in itself.
  const draft = new URL(request.url).searchParams.get("draft") === "1";
  const app = draft || wantsJson(request);   // the panel and the app read the answer; the plain web form follows the redirect
  const gone = () => app ? json({ ok: false, ended: true, error: "This preview has ended." }, 410) : plainPage(410, "This preview has ended", `<a href="${escapeHtml(`${SITE}/online-menu`)}">Start a new one</a>.`);
  const oops = (text, field = "") => app ? json({ ok: false, error: text, ...(field ? { field } : {}) }, 400) : plainPage(400, "That didn't work", `${escapeHtml(text)} <a href="javascript:history.back()">Go back</a> and try again.`);
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS) return gone();
  const row = await env.DB.prepare(`SELECT status, expires_at, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || (row.expires_at <= new Date(now).toISOString() && !row.free_project_id)) return gone();
  const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
  if (!data?.menu) return gone();
  const holidayLine = isOccasion(data.occasion) ? `${OCCASION_NAMES[data.occasion]} menu` : "";
  if (!draft && Number(data.customized || 0) >= MAX_CUSTOMIZE) return oops("This preview has been updated as many times as a free preview allows.");
  const form = await request.formData().catch(() => null);
  if (!form) return oops("We couldn't read the upload.");
  const design = menuDesignFor(String(form.get("design") || "")) || designsFor(data.occasion)[0];
  const custom = { ...(data.custom || {}) };
  const file = draft ? null : form.get("logo");
  if (draft && /^image\/(png|jpeg|webp)$/.test(String(form.get("logo_new") || ""))) {
    custom.logo = { mime: String(form.get("logo_new")) };
    custom.logo_info = parseLogoInfo(form.get("logo_info")) || (custom.logo.mime === "image/jpeg" ? { t: 0, l: null, c: null, b: 1 } : null);
  } else if (file && typeof file === "object" && typeof file.arrayBuffer === "function" && file.size > 0) {
    if (file.size > MAX_LOGO_BYTES) return oops("That logo is over 1.5 MB. Try a smaller PNG or JPG.", "logo");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffImage(bytes);
    if (!type) return oops("The logo has to be a PNG, JPG or WebP image.", "logo");
    await env.ASSETS.put(`menu-previews/${token}/logo`, bytes, { httpMetadata: { contentType: type.mime } });
    custom.logo = { mime: type.mime };
    // The browser's measurement of this logo (none if its script didn't run: a JPEG is then treated as a solid box).
    custom.logo_info = parseLogoInfo(form.get("logo_info")) || (type.mime === "image/jpeg" ? { t: 0, l: null, c: null, b: 1 } : null);
  } else if (form.get("remove_logo") === "1") { delete custom.logo; delete custom.logo_info; }
  const bg = String(form.get("logo_bg") || "");
  if (LOGO_MODES.includes(bg)) custom.logo_bg = bg;
  if (form.has("business_name")) {
    const name = cleanText(form.get("business_name"), 80);
    custom.name = name && name !== data.business ? name : "";
  }
  // Hiding the name only makes sense with a logo to show instead (design.js ignores it without one).
  custom.hide_name = form.get("hide_name") === "1";
  const brand = String(form.get("brand") || "").trim().toLowerCase();
  custom.color = form.get("use_brand") === "1" && hexOk(brand) ? brand : "";
  if (form.has("subtitle")) {
    const line = cleanText(form.get("subtitle"), 60);
    custom.subtitle = line && line.toLowerCase() !== "menu" && line.toLowerCase() !== holidayLine.toLowerCase() ? line : "";
  }
  // Items and prices (owner, Nov 14, 2026: "the edit would be in the customize window"): the buyer fixes what the
  // reader got wrong, or changes prices, before Make it live. Their menu, so nothing is checked against the file;
  // the edited menu is what the paid menu is built from (menuPreviewChoice).
  let menu = data.menu;
  let edited = data.menu_edited === true;
  const typed = form.get("menu_json");
  if (typeof typed === "string" && typed.trim()) {
    let parsed = null;
    try { parsed = JSON.parse(typed); } catch { parsed = null; }
    if (parsed && typeof parsed === "object") {
      const { menu: next, problems } = cleanMenu(parsed);
      if (problems.length) return oops(problems[0], "menu_json");
      const same = (m) => JSON.stringify({ s: (m.sections || []).map((s) => [s.name, (s.items || []).map((i) => [i.name, i.description || "", i.price || ""])]), n: m.notes || "" });
      if (diffMenus(data.menu, next).length || same(data.menu) !== same(next)) { menu = { ...data.menu, sections: next.sections, notes: next.notes }; edited = true; }
    }
  }
  // The allergen check (Dec 1, 2026): the box in Customize, dated the day it was first ticked; carried to the live menu.
  const wasChecked = checkedDate(data.menu?.allergens_checked);
  const nowChecked = form.get("allergens_checked") === "1";
  if (Boolean(wasChecked) !== nowChecked) {
    menu = { ...menu };
    if (nowChecked) menu.allergens_checked = pacificToday(new Date(now)); else delete menu.allergens_checked;
    edited = true;
  }
  if (draft) {
    const list = designsFor(data.occasion);
    const page = publicPreviewPage(renderMenuDesign({ ...data, menu, custom }, design.key, custom.logo ? draftLogo(custom.logo.mime) : null), token, { index: list.indexOf(design), shown: design, occasion: isOccasion(data.occasion) ? data.occasion : null });
    return json({ ok: true, html: draftPage(stackSizePrices(page)) });
  }
  await storeMenuDesigns(env, token, { ...data, menu, ...(edited ? { menu_edited: true } : {}), custom, customized: Number(data.customized || 0) + 1 });
  if (app) return json({ ok: true, design: design.key, url: designUrl(token, design.key) });
  return new Response(null, { status: 303, headers: { Location: designUrl(token, design.key), "Cache-Control": "no-store" } });
}

// Public previews can go to checkout for HANDOFF_DAYS; prospect previews for as long as they last.
// A preview whose menu went live on the free plan stays open: it is how that business upgrades.
const withinHandoff = (row, now) => Boolean(row.free_project_id) || Date.parse(row.created_at) >= now - (row.campaign === "prospect" ? PROSPECT_DAYS + 1 : HANDOFF_DAYS) * 86400000;

// "Make it live" on a design: remember the design (the paid menu is built in it), then checkout.
async function handlePreviewChoose(env, token, key, { now = Date.now(), request = null } = {}) {
  const design = menuDesignFor(key);
  if (!/^[a-f0-9]{36}$/.test(token) || !design || !env.DB) return plainPage(404, "Preview not found", `See <a href="${escapeHtml(`${SITE}/online-menu`)}">Online Menu + QR</a>.`);
  const row = await env.DB.prepare(`SELECT status, created_at, campaign, occasion, email, business, request_id, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || !withinHandoff(row, now)) return plainPage(410, "This preview has ended", `See <a href="${escapeHtml(homePage(row?.occasion))}">${isOccasion(row?.occasion) ? "Holiday Menu" : "Online Menu + QR"}</a>.`);
  await env.DB.prepare(`UPDATE menu_previews SET design = ? WHERE token = ?`).bind(design.key, token).run();
  if (isOccasion(row.occasion)) {
    const to = (url) => new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
    // Already ordered from this preview: back to that order's Success page, never a second order.
    const done = await env.DB.prepare(`
        SELECT o.id AS id, o.stripe_checkout_session_id AS session FROM orders o JOIN order_items oi ON oi.order_id = o.id
        WHERE o.payment_status = 'PAID' AND json_extract(oi.metadata_json, '$.holiday_menu.preview') = ? ORDER BY o.created_at DESC LIMIT 1`).bind(token).first().catch(() => null);
    if (done?.session) return to(`${SITE}/checkoutsuccess.html?session_id=${encodeURIComponent(done.session)}&order_id=${encodeURIComponent(done.id)}`);
    // Covered by this email's order for both holidays (owner, Nov 12, 2026): no checkout at all. The order is made
    // here, in the environment the first one was paid in, and the buyer lands on the Success page. Link checkers
    // that follow the button never place an order; if anything fails, the Start page still can.
    const agent = request?.headers?.get("User-Agent") || "";
    const cover = agent && !SCANNER.test(agent) ? await prepaidCover(env, row.email, row.occasion, { now }).catch(() => null) : null;
    if (cover) {
      const out = await completePrepaidHoliday(env, cover.environment, { token, email: row.email, business: row.business || cover.business || "",
        name: [cover.first_name, cover.last_name].filter(Boolean).join(" "), phone: cover.phone || "", requestId: row.request_id || "" })
        .catch((error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      if (out.ok) return to(out.url);
      console.error("Completing a covered holiday menu failed:", out.error);
    }
  }
  const both = isOccasion(row.occasion) && parseJsonOrNull(await (await env.ASSETS?.get(`menu-previews/${token}/data.json`).catch(() => null))?.text().catch(() => null))?.both === true;
  return new Response(null, { status: 303, headers: { Location: startUrl(token, row.occasion, both), "Cache-Control": "no-store" } });
}

// The paid menu's design and customizing: the preview made from the same menu file as the order (the order's
// "Document ref"), its saved design (null if the buyer went to checkout without choosing one) and Customize settings.
async function menuPreviewChoice(env, orderId) {
  if (!orderId || !env.DB || !env.ASSETS) return null;
  const order = await env.DB.prepare(`SELECT notes FROM orders WHERE id = ?`).bind(orderId).first();
  const reference = /Document ref: ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(order?.notes || "")?.[1];
  let row = reference ? await env.DB.prepare(`SELECT token, design, occasion FROM menu_previews WHERE request_id = ? AND status = 'READY' ORDER BY created_at DESC LIMIT 1`).bind(reference.toLowerCase()).first() : null;
  // The order also names the preview it came from ("Preview ref", sent by the Start page): a buyer who adds a file
  // at checkout gets a new document reference, and the design and name they chose in the preview must still be
  // used (owner's sandbox order, Nov 12, 2026: Modern and a changed name were chosen, the plain menu came out).
  if (!row) {
    const preview = /Preview ref: ([a-f0-9]{36})(?![a-f0-9])/i.exec(order?.notes || "")?.[1];
    if (preview) row = await env.DB.prepare(`SELECT token, design, occasion FROM menu_previews WHERE token = ? AND status = 'READY'`).bind(preview.toLowerCase()).first();
  }
  // A Holiday Menu names the preview it was made from on its order item: a holiday prospect email's preview shows the
  // business's regular menu in the holiday designs, and the buyer uploads the holiday menu itself at checkout.
  let holiday = null;
  if (!row) {
    const item = await env.DB.prepare(`SELECT metadata_json FROM order_items WHERE order_id = ? AND json_extract(metadata_json, '$.holiday_menu.occasion') IS NOT NULL LIMIT 1`).bind(orderId).first().catch(() => null);
    holiday = parseJsonOrNull(item?.metadata_json)?.holiday_menu || null;
    if (/^[a-f0-9]{36}$/.test(String(holiday?.preview || ""))) row = await env.DB.prepare(`SELECT token, design, occasion FROM menu_previews WHERE token = ? AND status = 'READY'`).bind(holiday.preview).first();
  }
  if (!row && isOccasion(holiday?.occasion)) {
    return { token: null, design: menuDesignFor(holiday.design)?.occasion ? holiday.design : designsFor(holiday.occasion)[0].key, occasion: holiday.occasion, custom: { subtitle: `${OCCASION_NAMES[holiday.occasion]} Menu` }, logoDataUri: null };
  }
  if (!row) return null;
  const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${row.token}/data.json`))?.text());
  if (!data) return null;
  const custom = data.custom || {};
  // A holiday preview chosen without a design gets that holiday's first design, not a regular one.
  const design = menuDesignFor(row.design) ? row.design : isOccasion(row.occasion) ? designsFor(row.occasion)[0].key : null;
  if (!custom.subtitle && isOccasion(row.occasion)) custom.subtitle = `${OCCASION_NAMES[row.occasion]} Menu`;
  return { token: row.token, design, occasion: isOccasion(row.occasion) ? row.occasion : null, custom, logoDataUri: await loadPreviewLogo(env, row.token, custom).catch(() => null),
    // The items and prices as the buyer edited them in Customize (Nov 14, 2026); null = build from the file's read.
    menu: data.menu_edited === true && data.menu?.sections?.length ? { sections: data.menu.sections, notes: data.menu.notes || "", ...(checkedDate(data.menu.allergens_checked) ? { allergens_checked: data.menu.allergens_checked } : {}) } : null };
}

// Checkout prefill for "Make it live": the stored upload, so the buyer isn't asked for the file again.
async function handlePreviewHandoff(env, token, { now = Date.now() } = {}) {
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB) return json({ ok: false }, 404);
  const row = await env.DB.prepare(`SELECT request_id, email, business, status, created_at, campaign, occasion, design, free_project_id FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.status !== "READY" || !withinHandoff(row, now)) return json({ ok: false }, 404);
  // A prospect preview read from a web page (not a file) has no stored file to attach: checkout asks for one.
  const upload = await env.DB.prepare(`SELECT payload FROM mm_booking_requests WHERE id = ?`).bind(row.request_id).first().catch(() => null);
  const file = !!parseJsonOrNull(upload?.payload)?.document?.storageKey;
  const chosen = !isOccasion(row.occasion) && menuDesignFor(row.design) ? { design: menuDesignFor(row.design).label } : {};
  const holiday = isOccasion(row.occasion) ? { occasion: row.occasion, occasion_name: OCCASION_NAMES[row.occasion], design: (menuDesignFor(row.design) || designsFor(row.occasion)[0]).label } : {};
  // What this email will be charged for the holiday (59, 30 for a second menu, or 0 when an order for both already
  // covers it), so the Start page shows the real total. Checkout prices it again from the email typed there.
  const quote = isOccasion(row.occasion) ? await holidayQuote(env, row.email, row.occasion, { now }).catch(() => null) : null;
  // A rep preview made without the business's email holds the owner inbox: the buyer types their own at checkout.
  const email = row.campaign === "rep" && String(row.email || "").toLowerCase() === String(ownerEmailAddress(env)).toLowerCase() ? "" : row.email;
  return json({ ok: true, business: row.business, email, ...(file ? { request_id: row.request_id } : {}), ...chosen, ...holiday, ...(quote ? { holiday_price_cents: quote.price_cents, holiday_prepaid: quote.prepaid === true } : {}) });
}

// GET /api/menu-preview/showcase/<token>/<design>[/<format>] (rep-showcase.js), drawn from the stored read.
// The three plans' monthly prices for the showcase's plan comparison, from the catalog the site's pages read; the
// figures here are only used if the catalog can't be read.
async function showcasePlans(env) {
  const cents = { MENU_PLUS: PLUS_MONTH_CENTS, MENU_PRO: 3900, BUNDLE_PREMIUM: 7900 };
  try {
    const offers = (await (await getSiteCatalog(env)).json())?.offers || [];
    for (const code of Object.keys(cents)) {
      const month = Number(offers.find((o) => o?.code === code && o.on_sale)?.prices?.month);
      if (month > 0) cents[code] = month;
    }
  } catch { /* keep the figures above */ }
  return { plus: dollars(cents.MENU_PLUS), pro: dollars(cents.MENU_PRO), max: dollars(cents.BUNDLE_PREMIUM),
    setup: dollars(MENU_PACKAGE_PRICING.setupCents), noSetup: setupWaiverOn() };
}

async function handlePreviewShowcase(request, env, token, design, format, opts = {}) {
  if (!await isRepDevice(request, env)) return new Response(null, { status: 303, headers: { Location: `/api/menu-preview/view/${token}/${design}`, "Cache-Control": "no-store" } });
  return handleRepShowcase(request, env, token, design, format, { ...opts, loadLogo: loadPreviewLogo, renderDesign: renderMenuDesign,
    chooseUrl, buyLabel: setupLine(), ownerEmail: ownerEmailAddress(env), plans: format ? null : await showcasePlans(env) });
}

export { handleRepLink, handlePreviewShowcase, repUrl, REP_PER_DAY };
export { runPreviewReminders, handlePreviewCreate, handlePreviewView, handlePreviewState, handlePreviewLogo, handlePreviewHandoff, handlePreviewCustomize, handlePreviewChoose, menuPreviewChoice, publicPreviewPage, renderMenuDesign, loadPreviewLogo, storeMenuDesigns, viewUrl, PREVIEW_HOURS, PROSPECT_DAYS, PER_DAY, PER_NETWORK_DAY, PER_EMAIL };
