// Rep showcase (owner, Nov 19, 2026): "take a pic of a menu and then show them all that it generates in just the rep
// mode". On a walk-in, after rep mode has made a business's preview, every format the paid Online Menu + QR delivers
// can be shown on the spot, in the design on screen: the QR code, the table tent, the tri-fold, the print menu and the
// TV screen. Nothing waits for owner approval, because nothing is delivered: every page carries the preview watermark,
// can't be printed, and the QR code opens the preview itself, which ends with it.
// Only previews made in rep mode (campaign 'rep') have a showcase; public previews don't, so it gives nothing away.
// Cost: none beyond the preview. The pages are drawn as HTML on request (no AI read, no headless browser, no PDF).
//   GET /api/menu-preview/showcase/<token>/<design>           the list of formats
//   GET /api/menu-preview/showcase/<token>/<design>/<format>  one format: qr | tent | trifold | print | tv (?p=2 for TV screen 2)
//   GET /api/menu-preview/showcase/<token>/<design>/lang?lang=<code>   the phone menu in another language (owner, Nov 19)
// Languages: one AI call per language per preview (about 3 to 6 cents), saved in R2, so showing it again is free.
// At most LANG_CAP languages per preview. Buying: the list of formats ends with a QR code the owner scans to check out
// on their own phone, and a checkout button for the tablet (no free plan since Nov 19, 2026). The tri-fold is marked
// "Pro": it comes with MΞNU Pro and Max, not Plus (languages and the table tent come with Plus since Dec 29, 2026).
import QRCode from "qrcode/lib/browser.js";
import { parseJsonOrNull, simplePage } from "../lib/http.js";
import { escapeHtml } from "../lib/email.js";
import { buildPrintHtml } from "../producers/menu-qr/print-html.js";
import { buildTriFoldPdf } from "../producers/menu-qr/print-pdf.js";
import { TRI_FOLD_NOTE } from "../producers/menu-qr/trifold-check.js";
import { buildTvMenuHtml, qrModulesToSvg, TURN_SECONDS } from "../producers/menu-qr/tv-menu.js";
import { parseMenuHtml } from "../producers/menu-care/menu-edit.js";
import { menuDesignFor } from "../producers/menu-qr/menu-designs.js";
import { FONTS, readStyleMeta } from "../producers/menu-qr/style.js";
import { LANGUAGES, pageStrings, translateMenuHtml, translateStrings } from "../producers/menu-qr/translate.js";

const SITE = "https://menu-made.com";
const FORMATS = [
  { key: "qr", label: "QR code", blurb: "For tables, the window and the counter. Scan it with your phone now." },
  { key: "tent", label: "Table tent", blurb: "Folds to stand on each table, with the QR code and how to use it." },
  { key: "trifold", pro: true, label: "Tri-fold to-go menu", blurb: "Folds in three, both sides printed." },
  { key: "print", label: "Print menu", blurb: "The whole menu on letter pages, with the QR code." },
  { key: "tv", label: "TV screen", blurb: "The menu for a TV or display, long menus rotate through screens." },
  { key: "lang", label: "Languages", blurb: "The same menu in Chinese, Spanish, Vietnamese and more. Guests tap their language." }
];
const LANG_CAP = 6;
const TRI_FOLD_DESIGN_NOTE = "This menu is too long for a tri-fold in this design. It may fit in another design, and the print menu fits any length.";
const PRINT_FORMAT = { tent: "table-tent.pdf", trifold: "tri-fold.pdf", print: "print.pdf" };

const showcaseUrl = (token, design, format = "") => `/api/menu-preview/showcase/${token}/${design}${format ? `/${format}` : ""}`;
const HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

const MARK = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><text x="130" y="90" text-anchor="middle" transform="rotate(-24 130 80)" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#071f2c" fill-opacity=".13">PREVIEW · NOT LIVE</text></svg>`);

// The bar at the top of every showcase page, the watermark over everything, and no printing.
// watermark: false on the All formats page, which lists the formats and shows none of them (owner, Dec 16, 2026:
// "remove the Preview Not Live from the background in the All Formats page"). Every format's own page keeps it.
function chrome(token, design, title, { watermark = true } = {}) {
  const css = `<style>
  .mm-show { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 14px; background: #071f2c; color: #e8f6f7; font: 600 15px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
  .mm-show a { padding: 10px 16px; border-radius: 8px; background: #ffffff1f; box-shadow: inset 0 0 0 2px #ffffff66; color: #fff; text-decoration: none; font-weight: 700; }
  .mm-show span { flex: 1; min-width: 0; }
  ${watermark ? `body::after { content: ""; position: fixed; inset: 0; z-index: 19; pointer-events: none; background-image: url("data:image/svg+xml,${MARK}"); }` : ""}
  @media print { body > * { display: none !important; } body::before { content: "This is a preview from menu-made.com and can't be printed."; display: block; padding: 40px; font: 18px system-ui, sans-serif; } }
</style>`;
  const bar = `<nav class="mm-show" aria-label="Formats"><a href="${escapeHtml(showcaseUrl(token, design))}">All formats</a><span>${escapeHtml(title)} · preview</span></nav>`;
  return { css, bar };
}

// Print layouts are sized in inches for paper. Each is drawn in a frame exactly one sheet wide, so it is laid out as
// the PDF is, and the frame is scaled down to the screen (owner, Dec 16, 2026: "the printed PDF menu looks wide in
// the 12th template" - the layouts used to stretch to the tablet's width, and Gazette's columns ran 2.5 pages wide).
//   inches: the sheet's width.  turn: show it a quarter turn round (the table tent).  note: a line under the sheet.
//   overNote: shown in place of the sheet when the sheet marks itself as overflowing (a tri-fold too long for its design),
//   as a card in the middle of the page in the menu design's own colors and type (overCard: the card's inline style).
function onScreen(html, token, design, title, { inches = 8.5, turn = false, note = "", overNote = "", overCard = "" } = {}) {
  const { css, bar } = chrome(token, design, title);
  const width = Math.round(inches * 96);
  // The sheet tells this page how tall it came out, once its own layout script and images have settled. If the frame
  // is ever shorter than the sheet, the sheet can still be scrolled inside it, so nothing is out of reach.
  const report = `<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style><script>(function(){function h(){parent.postMessage({mmSheet:Math.ceil(Math.max(document.documentElement.scrollHeight,document.body.scrollHeight)),mmOver:document.documentElement.getAttribute("data-tri-fold")==="over"},"*");}window.addEventListener("load",function(){h();setTimeout(h,300);setTimeout(h,1200);setTimeout(h,3000);});h();})();</script>`;
  const sheet = html.replace("</body>", () => `${report}</body>`);
  // The frame's height comes from the sheet two ways, since either can fail on some browsers (owner, Dec 16, 2026:
  // the print menu and tri-fold were cut off after the first letter page's height on his tablet): the sheet's own
  // message, taken from any source because Safari can leave a sandboxed frame's message without one, and this page
  // reading the sheet's height itself, which the frame's allow-same-origin permits.
  const fit = `<script>(function(){var W=${width},H=${turn ? 1056 : Math.round(width * 11 / 8.5)},T=${turn ? "true" : "false"},p=document.querySelector(".mm-paper"),f=p.firstChild;
function fit(){var s=Math.min(1,(window.innerWidth-16)/(T?H:W));f.style.width=W+"px";f.style.height=H+"px";p.style.width=(T?H:W)*s+"px";p.style.height=(T?W:H)*s+"px";f.style.transform=(T?"translateX("+H*s+"px) rotate(90deg) ":"")+"scale("+s+")";}
function tall(h){h=Math.ceil(Number(h)||0);if(!T&&h>0&&h<60000&&h!==H){H=h;fit();}}
var N=${JSON.stringify(overNote)},gone=false;
function over(){if(!N||gone)return;gone=true;var w=document.createElement("div"),n=document.createElement("p");w.className="mm-over";n.style.cssText=${JSON.stringify(overCard)};n.textContent=N;w.appendChild(n);p.parentNode.replaceChild(w,p);}
function look(){if(gone)return;try{var d=f.contentDocument;if(d&&d.body){if(d.documentElement.getAttribute("data-tri-fold")==="over")return over();tall(Math.max(d.documentElement.scrollHeight,d.body.scrollHeight));}}catch(e){}}
window.addEventListener("message",function(e){if(gone||!e.data)return;if(e.data.mmOver)return over();if(e.data.mmSheet)tall(e.data.mmSheet);});window.addEventListener("resize",fit);f.addEventListener("load",function(){look();[300,1200,3000,6000].forEach(function(t){setTimeout(look,t);});});fit();look();})();</script>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title>${css}
<style>body{margin:0;background:#e9eef0}.mm-paper{position:relative;overflow:hidden;margin:12px auto;background:#fff;box-shadow:0 6px 24px rgba(0,0,0,.18)}.mm-paper iframe{display:block;border:0;transform-origin:0 0}.mm-over{display:grid;place-items:center;min-height:calc(100vh - 110px);padding:16px}.mm-over p{max-width:460px;margin:0;padding:30px 28px;border-radius:14px;text-align:center;font-size:19px;line-height:1.5;box-shadow:0 10px 30px rgba(0,0,0,.2)}.mm-fold{margin:0 auto 24px;padding:0 16px;max-width:560px;text-align:center;color:#26434f;font:600 15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}</style></head>
<body>${bar}<div class="mm-paper"><iframe title="${escapeHtml(title)}" sandbox="allow-scripts allow-same-origin" srcdoc="${escapeHtml(sheet)}"></iframe></div>${note ? `<p class="mm-fold">${escapeHtml(note)}</p>` : ""}${fit}</body></html>`;
}

// The bar's button goes back to the preview with Generate menu and Customize, in the design on screen (owner, Dec 16, 2026).
// The Max card wears the colors of the site's own cards (owner, Dec 16, 2026: "the same card colors as the cards in
// Two complementary skills" on the Work page): main.css .service-card, a teal gradient with a cyan line, white words
// and the role line's light cyan (--panel-strong to --panel, --brand-soft).
// Plus, Pro and Max side by side (owner, Dec 16, 2026: "showcase somehow that Pro and Max are not the same and how
// Max offers more"). The format cards above could only say "Pro & Max"; what Max adds is work done for the owner,
// which has no format to tap. Same wording as the plans page; prices from the catalog (plans, from public-preview.js).
function plansHtml(plans) {
  if (!plans) return "";
  const setup = plans.noSetup ? "no setup fee" : `+ ${plans.setup} setup`;
  const list = (items) => `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
  return `<h2>Three plans. Max does the work for you.</h2>
<p>Each plan has everything in the one before it.</p>
<div class="plans">
<section class="plan"><h3>MΞNU Plus</h3><p class="cost"><b>${escapeHtml(plans.plus)}/mo</b> ${escapeHtml(setup)}</p><p class="adds">Your menu online, done right:</p>${list(["Your menu online with its link and QR code", "Any of our designs", "Up to five more languages", "Print menu, table tents and TV screen", "Change prices and mark items sold out yourself"])}</section>
<section class="plan"><h3>MΞNU Pro</h3><p class="cost"><b>${escapeHtml(plans.pro)}/mo</b> ${escapeHtml(setup)}</p><p class="adds">Everything in Plus, and:</p>${list(["Your whole website, hosted on your own domain", "Change your menu once and your website changes too", "Building the website: $299 once, or included yearly", "Tri-fold to-go menu"])}</section>
<section class="plan max"><span class="tag">We do the work</span><h3>MΞNU Max</h3><p class="cost"><b>${escapeHtml(plans.max)}/mo</b> no setup fee</p><p class="adds">Everything in Pro, and:</p>${list(["We make your menu and website changes, within 1 business day", "Your Google profile kept current, with your menu on Google", "Replies to your Google reviews", "Accessibility checks of your website"])}<p class="why">Pro adds your website. Max takes the upkeep off your hands: send a change and it is made for you.</p></section>
</div>`;
}

// noTriFold: the menu is too long for a tri-fold (see triFoldFits below), so its card is left out and a line says why.
function hubPage(token, design, business, buy, plans = null, noTriFold = false) {
  const { css, bar } = chrome(token, design, business || "Your menu", { watermark: false });
  const cards = [`<a class="card" href="${escapeHtml(`${SITE}/api/menu-preview/view/${token}/${design}`)}"><b>Phone menu</b><small>What guests see when they scan.</small></a>`,
    ...FORMATS.filter((f) => !(noTriFold && f.key === "trifold")).map((f) => `<a class="card" href="${escapeHtml(showcaseUrl(token, design, f.key))}"><b>${escapeHtml(f.label)}${f.pro ? ' <i class="pro">Pro &amp; Max</i>' : ""}</b><small>${escapeHtml(f.blurb)}</small></a>`)].join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Everything you get</title>${css}
<style>body{margin:0;background:#0b2532;color:#e8f6f7;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{max-width:900px;margin:0 auto;padding:22px 16px 40px}h1{margin:0 0 6px;font-size:26px}h2{margin:30px 0 6px;font-size:22px}p{margin:0 0 18px;opacity:.85}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}.card{display:grid;gap:6px;padding:20px;border-radius:14px;background:#123848;color:#fff;text-decoration:none;box-shadow:inset 0 0 0 2px #00a7b555}.card b{font-size:20px}.card .pro{margin-left:6px;padding:2px 8px;border-radius:999px;background:#f2b705;color:#071f2c;font:700 12px/1.4 system-ui,sans-serif;vertical-align:middle;font-style:normal}.card small{font-size:14px;opacity:.85}.card:active{background:#00a7b5}
.buy{display:grid;grid-template-columns:auto 1fr;gap:20px;align-items:center;padding:20px;border-radius:14px;background:#fff;color:#071f2c}.buy svg{width:180px;height:180px;fill:#000;background:#fff}.buy b{display:block;font-size:20px}.buy p{opacity:1;margin:6px 0 14px}.buy a{display:inline-block;padding:12px 18px;border-radius:8px;background:#00a7b5;color:#fff;font-weight:700;text-decoration:none}
.none{margin:14px 0 0;font-size:14px}.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;align-items:start}.plan{position:relative;padding:20px;border-radius:14px;background:#123848;box-shadow:inset 0 0 0 2px #00a7b555}.plan h3{margin:0 0 4px;font-size:22px}.plan p{margin:0 0 10px;opacity:1}.plan .cost{font-size:14px}.plan .cost b{display:block;font-size:26px}.plan .adds{font-weight:700}.plan ul{margin:0;padding-left:20px;display:grid;gap:6px}.plan.max{background:linear-gradient(180deg,#0a7b85,#086871);color:#fff;border:1px solid cyan;box-shadow:0 16px 40px rgba(0,0,0,.35)}.plan.max .adds{color:#5ff2ff}.plan .tag{position:absolute;top:-12px;right:14px;padding:3px 10px;border-radius:999px;background:#f2b705;color:#071f2c;font:700 13px/1.4 system-ui,sans-serif}.plan .why{margin:14px 0 0;padding-top:12px;border-top:1px solid #ffffff40;font-weight:600}
@media (max-width:560px){.buy{grid-template-columns:1fr;justify-items:center;text-align:center}}</style></head>
<body>${bar.replace(/<a [^>]*>All formats<\/a>/, () => `<a href="${escapeHtml(`${SITE}/api/menu-preview/view/${token}/${design}`)}">&larr; Generate menu</a>`)}<main><h1>Everything ${escapeHtml(business || "your business")} gets</h1><p>One menu, made once, in every format. Tap any of them.</p><div class="grid">${cards}</div>${noTriFold ? `
<p class="none">${escapeHtml(TRI_FOLD_NOTE)}</p>` : ""}
${plansHtml(plans)}
<h2>Ready to make it live?</h2>
<div class="buy">${buy.qrSvg}<div><b>Scan with your phone to sign up</b><p>Opens checkout on your own phone, with this menu and design already attached: ${escapeHtml(buy.label)}. Your menu goes live as soon as we've checked it, usually the same day.</p><a href="${escapeHtml(buy.url)}">Check out on this tablet instead</a></div></div>
</main></body></html>`;
}

function qrPage(token, design, business, qrSvg, qrUrl, line = "") {
  const { css, bar } = chrome(token, design, "QR code");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>QR code</title>${css}
<style>body{margin:0;background:#fff;color:#071f2c;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{display:grid;justify-items:center;gap:14px;padding:28px 16px 40px;text-align:center}main svg{width:min(70vw,60vh,420px);height:auto;background:#fff;fill:#000}h1{margin:0;font-size:28px}p{margin:0;max-width:520px}.line{margin-top:-8px;letter-spacing:.14em;text-transform:uppercase;font-size:14px}small{color:#557}</style></head>
<body>${bar}<main><h1>${escapeHtml(business || "Your menu")}</h1>${line ? `<p class="line">${escapeHtml(line)}</p>` : ""}${qrSvg}<p><b>Scan it with your phone's camera.</b> It opens your menu, made from the photo a minute ago.</p><small>On the live version this code goes on your tables, window and receipts, and never changes when the menu does.</small></main></body></html>`;
}

function tvPage(token, design, screen, pageNumber) {
  const { css, bar } = chrome(token, design, "TV screen");
  const pages = screen.pages > 1
    ? `<div class="tvp">${Array.from({ length: screen.pages }, (_, i) => `<a href="${escapeHtml(`${showcaseUrl(token, design, "tv")}?p=${i + 1}`)}"${i + 1 === pageNumber ? ' aria-current="page"' : ""}>Screen ${i + 1}</a>`).join("")}<small>These change by themselves every ${TURN_SECONDS} seconds, as on a TV.</small></div>` : "";
  // A real TV moves to the next screen by itself (a Refresh header on the menu's own TV page). Here the screen sits
  // in a frame, so this page does it: when the line reaches the end, the next screen is fetched and put in the frame,
  // where it fades in (owner, Dec 16, 2026). If that fails, the page simply opens the next screen.
  const base = showcaseUrl(token, design, "tv");
  const turn = screen.pages > 1 ? `<script>(function(){var f=document.querySelector("iframe.tv"),n=${pageNumber},total=${screen.pages},base=${JSON.stringify(base)};
setInterval(function(){n=n%total+1;var url=base+"?p="+n;fetch(url,{credentials:"same-origin"}).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(t){var next=new DOMParser().parseFromString(t,"text/html").querySelector("iframe.tv");if(!next)throw 0;f.srcdoc=next.getAttribute("srcdoc");
Array.prototype.forEach.call(document.querySelectorAll(".tvp a"),function(a,i){if(i+1===n)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});history.replaceState(null,"",url);}).catch(function(){location.replace(url);});},${TURN_SECONDS * 1000});})();</script>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>TV screen</title>${css}
<style>body{margin:0;background:#1c1c1c;color:#eee;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.tv{display:block;width:min(100vw - 24px,(100vh - 140px) * 16 / 9);aspect-ratio:16/9;margin:14px auto 10px;border:10px solid #000;border-radius:10px;background:#000}.tvp{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;padding:0 12px 20px}.tvp a{padding:8px 14px;border-radius:8px;background:#333;color:#fff;text-decoration:none}.tvp a[aria-current]{background:#00a7b5}.tvp small{width:100%;text-align:center;opacity:.7}</style></head>
<body>${bar}<iframe class="tv" title="TV screen" sandbox srcdoc="${escapeHtml(screen.html)}"></iframe>${pages}${turn}</body></html>`;
}

// The phone menu in another language. ?lang=<code> translates (once per language, saved); no ?lang shows English
// with every language to pick from. A tap shows "Translating…" while the AI call runs.
async function languagePage(request, env, token, design, designHtml, opts) {
  const base = showcaseUrl(token, design, "lang");
  const want = new URL(request.url).searchParams.get("lang");
  const known = new Set(LANGUAGES.map((l) => l.code));
  const lang = want && known.has(want) ? want : null;
  const strings = {};
  if (lang) {
    const key = `menu-previews/${token}/lang-${design}-${lang}.json`;
    let saved = parseJsonOrNull(await (await env.ASSETS.get(key))?.text());
    if (!saved) {
      const done = (await env.ASSETS.list?.({ prefix: `menu-previews/${token}/lang-` }).catch(() => null))?.objects?.length || 0;
      const sorry = (text) => {
        const { css, bar } = chrome(token, design, "Languages");
        return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${css}</head><body style="margin:0;font:17px/1.5 system-ui,sans-serif">${bar}<p style="padding:24px">${escapeHtml(text)}</p></body></html>`, { status: 200, headers: HEADERS });
      };
      if (done >= LANG_CAP) return sorry(`This preview already has ${LANG_CAP} languages, the most a preview can show.`);
      if (!env.ANTHROPIC_API_KEY) return sorry("Translation isn't available right now.");
      try {
        saved = await translateStrings(env, { businessId: `preview:${token}`, lang, texts: pageStrings(designHtml) }, opts.translateDeps);
      } catch (error) {
        console.error("Rep showcase translation failed:", error instanceof Error ? error.message : String(error));
        return sorry("The translation didn't come through. Try again in a moment.");
      }
      await env.ASSETS.put(key, JSON.stringify(saved), { httpMetadata: { contentType: "application/json" } });
    }
    Object.assign(strings, saved);
  }
  const page = translateMenuHtml(designHtml, { lang, chosen: LANGUAGES.map((l) => l.code), row: { strings: lang ? { [lang]: strings } : {}, overrides: {} }, hostedUrl: base });
  const { css, bar } = chrome(token, design, "Languages");
  const busy = `<div id="mm-busy" style="position:fixed;inset:0;z-index:30;display:none;place-items:center;background:rgba(4,16,24,.7);color:#fff;font:700 20px system-ui,sans-serif">Translating…</div><script>document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".mm-langs a");if(a&&!a.hasAttribute("aria-current")){document.getElementById("mm-busy").style.display="grid";}});window.addEventListener("pageshow",function(){document.getElementById("mm-busy").style.display="none";});</script>`;
  const html = page.replace("</head>", () => `${css}<style>.mm-langs{position:sticky;top:52px;z-index:15}</style></head>`).replace(/<body([^>]*)>/, (m) => `${m}${bar}${busy}`);
  return new Response(html, { status: 200, headers: HEADERS });
}

async function handleRepShowcase(request, env, token, design, format, opts = {}) {
  const { now = Date.now(), loadLogo, renderDesign } = opts;
  const gone = () => simplePage(410, "Not available", "<p>This preview has ended, or it wasn't made in rep mode.</p>");
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB || !env.ASSETS || !menuDesignFor(design)) return gone();
  if (format && !FORMATS.some((f) => f.key === format)) return gone();
  const row = await env.DB.prepare(`SELECT status, expires_at, campaign, email, occasion FROM menu_previews WHERE token = ?`).bind(token).first();
  if (!row || row.campaign !== "rep" || row.status !== "READY" || row.expires_at <= new Date(now).toISOString()) return gone();
  const data = parseJsonOrNull(await (await env.ASSETS.get(`menu-previews/${token}/data.json`))?.text());
  if (!data?.menu) return gone();
  const business = data.custom?.name || data.business || "";
  // A menu too long for a tri-fold gets none (owner, Dec 16, 2026: "in the event that a menu is too large to fit onto
  // a trifold then it needs to be omitted"), in two steps:
  //  - No design can hold it: the tri-fold planner finds no size for it, the rule paying customers' menus follow
  //    (trifold-check.js). The Tri-fold card is left off the All formats page. If the check fails, the card stays.
  //  - It fits some designs and not others ("It fits in most of the other templates"; Night Market's cards need more
  //    room): the tri-fold page measures the real layout in the browser, and where the menu overflows the three
  //    panels even at the smallest type it shows TRI_FOLD_DESIGN_NOTE in place of a cut-off sheet (onScreen overNote).
  const triFoldFits = async (pageHtml, url) => {
    try {
      return Boolean(await buildTriFoldPdf({ ...parseMenuHtml(pageHtml), qrModules: QRCode.create(url, { errorCorrectionLevel: "M" }).modules, qrUrl: url, planOnly: true }));
    } catch { return true; }
  };
  if (!format) {
    const url = opts.chooseUrl(token, design);
    // A holiday menu has its own price on the Start page.
    const buy = { url, label: row.occasion ? "The holiday price shows at checkout" : opts.buyLabel, qrSvg: qrModulesToSvg(QRCode.create(url, { errorCorrectionLevel: "M" }).modules),
      email: row.email && row.email.toLowerCase() !== String(opts.ownerEmail || "").toLowerCase() ? row.email : "" };
    const fits = await triFoldFits(renderDesign(data, design, await loadLogo(env, token, data.custom)), `${SITE}/api/menu-preview/view/${token}/${design}`);
    return new Response(hubPage(token, design, business, buy, opts.plans || null, !fits), { status: 200, headers: HEADERS });
  }

  const designHtml = renderDesign(data, design, await loadLogo(env, token, data.custom));
  const qrUrl = `${SITE}/api/menu-preview/view/${token}/${design}`;
  const qrSvg = qrModulesToSvg(QRCode.create(qrUrl, { errorCorrectionLevel: "M" }).modules);
  const title = FORMATS.find((f) => f.key === format).label;
  const sorry = (text) => {
    const { css, bar } = chrome(token, design, title);
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${css}</head><body style="margin:0;font:17px/1.5 system-ui,sans-serif">${bar}<p style="padding:24px">${escapeHtml(text)}</p></body></html>`, { status: 200, headers: HEADERS });
  };

  if (format === "trifold" && !await triFoldFits(designHtml, qrUrl)) return sorry(TRI_FOLD_NOTE);
  if (format === "lang") return languagePage(request, env, token, design, designHtml, opts);
  if (format === "qr") return new Response(qrPage(token, design, business, qrSvg, qrUrl, data.custom?.subtitle || ""), { status: 200, headers: HEADERS });
  if (format === "tv") {
    const parsed = (() => { try { return parseMenuHtml(designHtml); } catch { return null; } })();
    if (!parsed) return sorry("This menu can't be shown as a TV screen automatically.");
    const pageNumber = Number(new URL(request.url).searchParams.get("p")) || 1;
    const screen = buildTvMenuHtml({ ...parsed, qrSvg, page: pageNumber, pageHref: (n) => `${showcaseUrl(token, design, "tv")}?p=${n}` });
    return new Response(tvPage(token, design, screen, screen.page), { status: 200, headers: HEADERS });
  }
  const html = buildPrintHtml(PRINT_FORMAT[format], { pageHtml: designHtml, qrSvg, qrUrl });
  if (!html) return sorry(`This menu can't be laid out as a ${title.toLowerCase()} automatically. The phone menu and print menu still work.`);
  // The table tent shows as the whole sheet, both faces (owner, Dec 16, 2026: "needs to show full table tent like it
  // did before"), turned a quarter turn so the fold runs top to bottom and neither face is upside down ("can we make
  // it sideways"), with a line under it saying how it folds. Only the screen is turned; the printed sheet is unchanged.
  const how = format === "tent"
    ? { turn: true, note: "Fold along the dashed line in the middle, print facing out, and stand it up. Both sides then read right side up." }
    : format === "trifold" ? { inches: 11, overNote: TRI_FOLD_DESIGN_NOTE, overCard: noteCard(designHtml) } : {};
  return new Response(onScreen(html, token, design, title, how), { status: 200, headers: HEADERS });
}

// The "too long in this design" card takes the menu design's look (owner, Dec 16, 2026: "in the center of the page and
// give it the menu theme card"): its paper, text and highlight colors and its heading typeface, read from the page.
function noteCard(designHtml) {
  const theme = readStyleMeta(designHtml);
  const t = theme || { paper: "#fbf8f3", text: "#1d1d1b", accent: "#1f2a2e", headingFont: "classic-serif", bodyFont: "classic-serif" };
  const font = FONTS[t.headingFont === "script" ? t.bodyFont : t.headingFont] || FONTS["classic-serif"];
  return `background:${t.paper};color:${t.text};border:2px solid ${t.accent};font-family:${font}`;
}

// The button on a rep preview's bar, beside Generate menu and Customize.
function addShowcaseButton(page, token, design) {
  if (page.includes('class="mm-gen-all"') || !page.includes('class="mm-gen-next"')) return page;
  const css = `<style>.mm-gen-all{flex:none;padding:12px 18px;border-radius:8px;background:#f2b705;color:#071f2c!important;font:700 15px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-decoration:none}@media (max-width:600px){.mm-gen-all{padding:10px 12px;font-size:14px}}</style>`;
  const link = `<a class="mm-gen-all" href="${escapeHtml(showcaseUrl(token, design))}">All formats</a>`;
  return page.replace("</head>", () => `${css}</head>`).replace(/(<a class="mm-gen-next")/, (m) => `${link}\n  ${m}`);
}

export { handleRepShowcase, addShowcaseButton, FORMATS as SHOWCASE_FORMATS };
