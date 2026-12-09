// The site generator's builder: one business, one design -> the files of a complete site with separate pages
// (owner, Nov 6, 2026: "keep all the pages as separate pages", and the menu never at or near the top of the home page):
//   index.html    the design's hero, then About and Visit (hours and contact); the menu is one tap away, not on it
//   menu.html     the menu (or services), only when there is one
//   about.html    the story
//   contact.html  hours, address, phone, links
//   styles.css    the design
// plus the business's images at the paths given in site.logo / site.photos. The same files are shown in the generator,
// delivered in the zip, and served when Menu-made hosts the site.
import { BASE_CSS, brandOr, esc, inkOn, nameEl, page, siteData, socialIcons } from "./common.js";
import { logoTreatment } from "../../menu-qr/design.js";
import { luminance } from "../../menu-qr/style.js";
import { DESIGNS, DESIGN_KEYS, designFor, designForStyle } from "./designs.js";

const PAGES = { "index.html": "Home", "menu.html": "Menu", "about.html": "About", "contact.html": "Contact" };

// Removes the element that starts at `start` (an index of its "<tag"), counting nested tags of the same name.
function removeAt(html, start) {
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) return html;
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    if (m[1]) { depth--; if (depth === 0) return html.slice(0, start) + html.slice(re.lastIndex); }
    else if (!m[0].endsWith("/>")) depth++;
  }
  return html;
}
const startOf = (html, attr) => { const i = html.search(new RegExp(`<[a-z0-9]+\\b[^>]*\\s${attr}[\\s>]`, "i")); return i; };
function drop(html, attr) {
  const i = startOf(html, attr);
  return i < 0 ? html : removeAt(html, i);
}

// Where the element starting at `start` closes (the index of its closing tag), or -1.
function closeAt(html, start) {
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))?.[1];
  if (!name) return -1;
  const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    if (m[1]) { depth--; if (depth === 0) return m.index; } else if (!m[0].endsWith("/>")) depth++;
  }
  return -1;
}
// After the element's own heading (or at its end when it has none).
function afterHeading(html, attr, snippet) {
  const i = startOf(html, attr);
  const end = i < 0 ? -1 : closeAt(html, i);
  if (end < 0) return html;
  const h = html.slice(i, end).search(/<\/h2>/i);
  return h < 0 ? html.slice(0, end) + snippet + html.slice(end) : html.slice(0, i + h + 5) + snippet + html.slice(i + h + 5);
}
function appendInside(html, attr, snippet) {
  const i = startOf(html, attr);
  const end = i < 0 ? -1 : closeAt(html, i);
  return end < 0 ? html : html.slice(0, end) + snippet + html.slice(end);
}

// Inner pages (owner, Nov 6, 2026: "most templates don't use the images on the other pages", "logo is too small"):
// a full-width photo band before <main> (a different photo per page where there are enough). It carries the logo and
// name only when the page's header doesn't (Trattoria's header is just the navigation); no photo and nothing to carry
// = no band.
const BAND_PHOTO = { "menu.html": [2, 1, 0], "about.html": [3, 0], "contact.html": [4, 1, 0] };
function pageBand(d, file, brand, headerHasBrand) {
  const spot = { "menu.html": "menu", "about.html": "about", "contact.html": "contact" }[file];
  // Their own pages (full site) start plain: one photo repeated on 20 pages looks wrong.
  const pick = !spot && file.startsWith("p-") ? null : d.noPhoto.includes(spot) ? null : (BAND_PHOTO[file] || [0]).map((i) => d.photos[i]).find(Boolean);
  if (!pick && headerHasBrand) return "";
  const img = pick ? `<img class="pb-img"${d.spotMarks && spot ? ` data-spot="${spot}"` : ""} src="${esc(pick.path)}" alt="${esc(pick.alt || "")}">` : "";
  const logo = d.logo ? `<img class="pb-logo" src="${esc(d.logo.path)}" alt="">` : "";
  const words = headerHasBrand ? "" : `<div class="pb-in">${logo}${nameEl(d, "p", "pb-name")}</div>`;
  return `<div class="page-band${pick ? "" : " plain"}${words ? "" : " photo-only"}" style="--pb:${brand};--pb-ink:${inkOn(brand)}">${img}${words}</div>\n`;
}
// The buyer's own photos beyond the two Home shows, on the About page.
function gallery(d) {
  const own = d.allPhotos.filter((p) => !p.sample);
  if (own.length < 3) return "";
  const onHome = [d.photos[0], d.photos[1]];
  return `<div class="gallery">${own.filter((p) => !onHome.includes(p)).slice(0, own.length - 2).map((p) => `<img src="${esc(p.path)}" alt="${esc(p.alt || "")}" loading="lazy">`).join("")}</div>`;
}
// Contact form (owner, Nov 6, 2026). On a bought site it posts to Menu-made, which emails the business; in the
// generator it's shown but doesn't send.
// No menu (owner, Dec 2, 2026: a bar like Lion's Den "may not offer any food or menu and rely on catering with buy outs";
// "They could use a new website"): the site leads with private events instead, on Home and Contact, in every design
// that doesn't already carry its own events panel (Lounge and Neon do). "Plan an event" goes to the contact form.
function noMenuEvents(d) {
  const go = d.eventsUrl ? `${esc(d.eventsUrl)}" rel="noopener` : "#visit";
  return `<div class="mm-events"><h3>Private events</h3><p>${d.services ? "Planning an event with us?" : "Birthdays, work parties, catered events and full buyouts."} ${d.eventsUrl ? "Book it online" : "Tell us the date and how many guests"}${d.phone ? ", or give us a call" : ""}.</p><div class="mm-events-acts"><a class="mm-events-go" href="${go}">Plan an event</a>${d.phone ? `<a class="mm-events-call" href="tel:${esc(d.tel)}">Call ${esc(d.phone)}</a>` : ""}</div></div>`;
}

function contactForm(d, action) {
  const off = !action;
  return `<form class="cform" method="post" action="${off ? "#" : esc(action)}"${off ? ' data-preview="1"' : ""}><h3>Send us a message</h3>
<fieldset${off ? " disabled" : ""}><label>Your name<input name="name" autocomplete="name" required maxlength="100"></label>
<label>Email<input type="email" name="email" autocomplete="email" maxlength="150"></label>
<label>Phone <small>(optional)</small><input type="tel" name="phone" autocomplete="tel" maxlength="40"></label>
<label>Message<textarea name="message" rows="5" required maxlength="3000"></textarea></label>
<label class="hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
<button type="submit">Send message</button></fieldset>${off ? '<p class="cform-note">Preview: the form sends to your email once your site is live.</p>' : ""}</form>`;
}

function composePage(body, file, hasMenu) {
  let html = body;
  if (file !== "index.html") html = drop(html, "data-hero");
  // A page of their own (full site) keeps none of the home page's sections: its content goes into <main>.
  const keep = { "index.html": ["about", "visit"], "menu.html": ["menu"], "about.html": ["about"], "contact.html": ["visit"] }[file] || [];
  for (const id of ["menu", "about", "visit"]) if (!keep.includes(id)) html = drop(html, `id="${id}"`);
  // Links between pages instead of anchors within one page.
  html = html.replace(/href="#menu"/g, `href="${hasMenu ? "menu.html" : "index.html"}"`).replace(/href="#about"/g, 'href="about.html"').replace(/href="#visit"/g, 'href="contact.html"')
    .replace(/(<a(?![^>]*class="skip")[^>]*?)href="#main"/g, '$1href="index.html"');
  // Mark the current page in the navigation.
  html = html.replace(new RegExp(`(<nav[^>]*>[\\s\\S]*?)<a href="${file}"`, "g"), (m, before) => `${before}<a aria-current="page" href="${file}"`);
  return html;
}

// Logo legibility (owner, Nov 7, 2026: the menu Customize's "Logo background", on websites too). The design's main
// logos get a treatment against the colour behind them (design.logoBg): none, a badge in a tone of the
// design, or a border for a logo with its own box (menu-qr/design.js logoTreatment). The page-band and footer
// logos sit on a plate: white by default (dark for a light logo), or the buyer's choice.
function decorateLogos(html, d, out, brand) {
  if (!d.logo) return html;
  const bg = out.logoBg || out.theme || "#ffffff";
  const theme = { paper: bg, text: luminance(bg) > 0.4 ? "#1d1d1f" : "#f7f4ee" };
  const mode = d.logoMode || "auto";
  const info = d.logo.info || null;
  const t = logoTreatment({ info, mode, isJpeg: /\.jpe?g$/i.test(d.logo.path || ""), headerBg: bg, theme, accent: brand });
  const vars = t.kind === "badge" ? ` style="--plate:${t.plate}"` : t.kind === "halo" ? ` style="--glow:${t.glow}"` : "";
  const plate = { none: "transparent", light: "#ffffff", dark: "#1d1d1f", accent: brand }[mode] || (info && info.l > 0.6 ? "#1d1d1f" : "#ffffff");
  const plateStyle = mode === "none" ? ` style="--plate:transparent;box-shadow:none;padding:0"` : ` style="--plate:${plate}"`;
  return html
    .replace(/<img class="logo"/g, `<img class="logo logo-${t.kind}"${vars}`)
    .replace(/<img class="(pb-logo|foot-logo)"/g, (m, cls) => `<img class="${cls}"${plateStyle}`);
}

// One of their own pages (full site), in the design's fonts and colours.
const paras = (text) => String(text || "").split(/\n\s*\n|\n/).map((t) => t.trim()).filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join("");
function extraPageHtml(pg) {
  const blocks = pg.blocks.map((b) => `<div class="mm-block">${b.heading ? `<h2>${esc(b.heading)}</h2>` : ""}${paras(b.text)}${b.items.length ? `<ul class="mm-cards">${b.items.map((i) => `<li><h3>${esc(i.name)}</h3>${i.detail ? `<p>${esc(i.detail)}</p>` : ""}</li>`).join("")}</ul>` : ""}${b.links.length ? `<p class="mm-links">${b.links.map((l) => `<a class="mm-link" href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join("")}</p>` : ""}</div>`).join("");
  return `<section class="mm-page" id="page"><div class="mm-page-in"><h1 class="mm-page-title">${esc(pg.title)}</h1>${pg.intro ? `<p class="mm-lead">${esc(pg.intro)}</p>` : ""}${blocks}</div></section>`;
}
// Every page, grouped, at the foot of every page: several designs hide their top menu on phones.
function siteMap(d) {
  if (!d.pageGroups.length) return "";
  const core = [["index.html", "Home"], ...(d.sections.length ? [["menu.html", d.menuLabel]] : []), ["about.html", "About"], ["contact.html", "Contact"]];
  const col = (label, links) => `<div><h3>${esc(label)}</h3><ul>${links.map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join("")}</ul></div>`;
  return `<nav class="mm-sitemap" aria-label="All pages">${col(d.name, core)}${d.pageGroups.map((g) => col(g.label, g.pages.map((p) => [`p-${p.slug}.html`, p.title]))).join("")}</nav>`;
}

// "Edit text" (owner, Dec 8, 2026: "let there be a edit text button on all the areas that have text", "that way we're
// not crowding the customize window"). The designs' own short wording (labels, small lines, buttons) can be changed per
// design: site.texts[design][default] = their words. An element whose whole text is one of these is changed on every
// page of that design, on the preview and the bought site; on the preview it also carries data-t, so the "Edit text"
// button of its area lists it. Section headings are edited through site.headings (every design) instead.
const LITERALS = ["We’d love to hear from you", "We’d love to see you", "Find us", "Hours", "Call", "Call us", "Come by", "Contact",
  "Welcome", "Holler", "Say hello", "Visit us", "Where", "Come on in", "Address", "Reach us", "Where we are", "Location", "Est. here",
  "Get in touch", "Hours and directions", "Our story", "Welcome in", "Contact us", "Contact and events", "Hours, directions and events",
  "Join us", "Private events", "The list", "The menu", "What we offer", "COME ON IN", "Throw a party", "Plan an event", "Send us a message",
  "See the menu", "See our menu"];
const LIT_SET = new Set(LITERALS.map((t) => esc(t)));
function applyTexts(html, texts, mark) {
  const own = texts && typeof texts === "object" ? texts : {};
  return html.replace(/<(?!h2\b)([a-z][a-z0-9]*)\b((?:\s[^<>]*)?)>([^<>]+)<\/\1>/g, (m, tag, attrs, inner) => {
    // Navigation links (plain <a> to a page) keep the page's name.
    if (!LIT_SET.has(inner) || /\sdata-t=/.test(attrs) || (tag === "a" && !/\sclass=/.test(attrs))) return m;
    const def = inner.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
    const mine = typeof own[def] === "string" && own[def].trim() ? esc(own[def].trim()) : inner;
    return `<${tag}${mark ? ` data-t="lit:${inner}"` : ""}${attrs}>${mine}</${tag}>`;
  });
}

function buildDesignSite(site, copy, key, { formAction = "", spotMarks = false } = {}) {
  const design = designFor(key);
  if (!design) throw new Error(`Unknown design ${key}`);
  const d = { ...siteData(site, copy), spotMarks };
  const out = design.render(d, site.brand);
  const brand = brandOr(site.brand, design.defaultBrand);
  const hasMenu = d.sections.length > 0;
  const files = {};
  // Private events in every design or none (owner, Dec 4, 2026): Lounge and Neon carry their own panel.
  if (d.events && !/<h3>Private events<\/h3>/.test(out.body)) out.body = afterHeading(out.body, 'id="visit"', noMenuEvents(d));
  const pages = { ...PAGES, ...Object.fromEntries(d.extraPages.map((pg) => [`p-${pg.slug}.html`, pg.title])) };
  const extraBySlug = new Map(d.extraPages.map((pg) => [`p-${pg.slug}.html`, pg]));
  for (const [file, label] of Object.entries(pages)) {
    if (file === "menu.html" && !hasMenu) continue;
    const title = file === "index.html" ? null : (file === "menu.html" ? d.menuLabel : label);
    let body = composePage(out.body, file, hasMenu);
    if (file !== "index.html") {
      const head = body.slice(0, Math.max(0, body.search(/<main\b/)));
      body = body.replace(/<main\b/, (m) => pageBand(d, file, brand, head.includes(esc(d.name))) + m);
    }
    if (file === "about.html") body = appendInside(body, 'id="about"', gallery(d));
    if (file === "contact.html") body = appendInside(body, 'id="visit"', contactForm(d, formAction));
    if (extraBySlug.has(file)) body = body.replace(/<main\b[^>]*>/, (m) => m + extraPageHtml(extraBySlug.get(file)));
    if (d.pageGroups.length) body = body.replace(/<\/footer>/, `${siteMap(d)}</footer>`);
    if (d.logo) body = body.replace(/<footer([^>]*)>/, (m) => `${m}<img class="foot-logo" src="${esc(d.logo.path)}" alt="">`);
    if (d.social.length) body = body.replace(/<footer([^>]*)>((?:<img class="foot-logo"[^>]*>)?)/, (m) => `${m}<p class="foot-social">${socialIcons(d)}</p>`);
    // Every page needs one main heading for screen readers and search. The sub-pages (and Farmhouse's home, whose name
    // is a styled line) have none of their own, so a hidden one goes first in <main>; nothing changes on screen.
    if (!/<h1[\s>]/.test(body)) body = body.replace(/<main\b[^>]*>/, (m) => `${m}<h1 class="vh">${title ? `${esc(title)} | ` : ""}${esc(d.name)}</h1>`);
    let html = page({ ...d, pageTitle: title }, { fonts: design.fonts, body, theme: out.theme });
    // The skip link needs a target on every page: without the hero, the page's own section.
    if (!/\sid="main"/.test(html)) html = html.replace('<a class="skip" href="#main">', `<a class="skip" href="#${{ "menu.html": "menu", "about.html": "about", "contact.html": "visit" }[file] || "page"}">`);
    html = applyTexts(html, site.texts?.[key], spotMarks);
    files[file] = decorateLogos(html, d, out, brand);
  }
  const ddBg = /^#[0-9a-f]{6}$/i.test(out.theme || "") ? out.theme : "#ffffff";
  files["styles.css"] = `${BASE_CSS}\n${out.css}\n${PARTS_CSS(brand)}\n:root{--dd-bg:${ddBg};--dd-ink:${inkOn(ddBg)}}\n${socialCss(key, brand)}\n`;
  const bodyCls = `soc-${key}${d.pageGroups.length ? " mm-full" : ""}`;
  for (const f of Object.keys(files)) if (f.endsWith(".html")) files[f] = files[f].replace(/<body([^>]*)>/, (m, attrs) => /class="/.test(attrs) ? m.replace(/class="/, `class="${bodyCls} `) : `<body${attrs} class="${bodyCls}">`);
  return files;
}

// Shared styles for the band, gallery, form and footer logo, after the design's own so they hold.
// No shadows behind logos (owner, Dec 5, 2026): plates, borders and a thin outline keep them readable instead.
const PARTS_CSS = (brand) => `.page-band{position:relative;display:flex;align-items:center;justify-content:center;min-height:clamp(200px,30vw,340px);overflow:hidden;background:#111;color:#fff;text-align:center}
.page-band.plain{background:var(--pb);color:var(--pb-ink)}.page-band .pb-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55}.page-band.photo-only{min-height:clamp(180px,26vw,320px)}.page-band.photo-only .pb-img{opacity:1}
.page-band .pb-in{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;padding:36px 20px}
.page-band .pb-logo{height:clamp(88px,12vw,128px);width:auto;max-width:min(320px,70vw);object-fit:contain;background:var(--plate,#fff);border-radius:16px;padding:10px}
.page-band .pb-name{margin:0;font-family:inherit;font-weight:800;font-size:clamp(28px,5vw,52px);line-height:1.1;text-shadow:0 2px 14px rgba(0,0,0,.35)}.page-band.plain .pb-name{text-shadow:none}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:32px 0 0}.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px}
.cform{max-width:620px;margin:36px auto 72px;text-align:left}.cform h3{margin:0 0 14px;font-size:1.5em;line-height:1.2}.cform fieldset{display:grid;gap:14px;margin:0;padding:0;border:0;min-width:0}
.cform label{display:grid;gap:6px;font-weight:700}.cform small{font-weight:400;opacity:.75}
.cform input,.cform textarea{width:100%;font:inherit;font-weight:400;padding:12px 14px;border:1.5px solid currentColor;border-color:color-mix(in srgb,currentColor 40%,transparent);border-radius:8px;background:transparent;color:inherit}
.cform textarea{resize:vertical}.cform .hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.cform button{justify-self:start;padding:14px 26px;border:0;border-radius:8px;background:${brand};color:${inkOn(brand)};font:inherit;font-weight:700;cursor:pointer}.cform fieldset[disabled]{opacity:.7}
.cform-note{margin:10px 0 0;font-size:.9em;opacity:.8}
.mm-events{grid-column:1/-1;max-width:760px;margin:0 auto 34px;padding:32px clamp(20px,5vw,48px);text-align:center;border:1.5px solid color-mix(in srgb,currentColor 30%,transparent);border-top:6px solid ${brand};border-radius:12px}.mm-events h3{margin:0 0 10px;font-size:clamp(26px,3.4vw,36px);line-height:1.15}.mm-events p{margin:0 auto 20px;max-width:46ch}
.mm-events-acts{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}.mm-events-go,.mm-events-call{display:inline-block;padding:13px 24px;border-radius:8px;font-weight:700;text-decoration:none}.mm-events-go{background:${brand};color:${inkOn(brand)}}.mm-events-call{color:inherit;box-shadow:inset 0 0 0 1.5px currentColor}
.foot-social{display:flex;justify-content:center;margin:0 0 14px}
.foot-logo{display:block;height:72px;width:auto;max-width:240px;object-fit:contain;margin:0 auto 12px;background:var(--plate,#fff);border-radius:12px;padding:8px}

.logo-badge{box-sizing:content-box;padding:8px 12px;border-radius:14px;background:var(--plate)}img.logo.logo-badge{max-width:calc(100% - 24px)}
.logo-boxed{border-radius:10px;border:2px solid ${brand}}
.mm-dd{position:relative;display:inline-flex;align-items:center}.mm-dd>a::after{content:"";display:inline-block;width:5px;height:5px;margin-left:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-3px) rotate(45deg);opacity:.7}
.mm-dd-pop{display:none;position:absolute;top:100%;left:50%;transform:translateX(-50%);z-index:40;padding-top:8px}.mm-dd:hover .mm-dd-pop,.mm-dd:focus-within .mm-dd-pop{display:block}.rail .mm-dd{display:flex}.rail .mm-dd-pop{top:0;left:100%;transform:none;padding:0 0 0 10px}
.mm-dd-list{display:grid;min-width:230px;max-width:300px;padding:8px;background:var(--dd-bg);color:var(--dd-ink);border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.28);text-align:left}
.mm-dd .mm-dd-list a{all:unset;display:block;box-sizing:border-box;padding:9px 12px;border-radius:8px;color:inherit;cursor:pointer;font:600 15px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;white-space:normal}.mm-dd .mm-dd-list a:hover,.mm-dd .mm-dd-list a:focus-visible,.mm-dd .mm-dd-list a[aria-current]{background:color-mix(in srgb,currentColor 12%,transparent)}.mm-dd .mm-dd-list a:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
@media(min-width:900px){.mm-full nav a{white-space:nowrap}.mm-full header nav{flex-wrap:wrap;overflow:visible}}
.mm-page{padding:clamp(36px,6vw,72px) 20px clamp(48px,7vw,88px)}.mm-page-in{max-width:960px;margin:0 auto}.mm-page-title{margin:0 0 14px;font-size:clamp(32px,5vw,54px);line-height:1.1}.mm-lead{margin:0 0 30px;font-size:1.15em;max-width:62ch;opacity:.9}
.mm-block{margin:0 0 38px}.mm-block h2{margin:0 0 12px;font-size:clamp(23px,3vw,32px);line-height:1.2}.mm-block p{margin:0 0 12px;max-width:68ch}
.mm-cards{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;margin:16px 0 0;padding:0}.mm-cards li{padding:18px 20px;border:1.5px solid color-mix(in srgb,currentColor 22%,transparent);border-top:4px solid ${brand};border-radius:12px}.mm-cards h3{margin:0 0 6px;font-size:1.08em;line-height:1.3}.mm-cards p{margin:0;opacity:.85;font-size:.96em}
.mm-links{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 0}.mm-link{display:inline-block;padding:12px 22px;border-radius:8px;background:${brand};color:${inkOn(brand)};font-weight:700;text-decoration:none}
.mm-sitemap{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:22px 28px;max-width:1080px;margin:0 auto 26px;padding:26px 20px 8px;text-align:left;border-top:1px solid color-mix(in srgb,currentColor 22%,transparent)}.mm-sitemap h3{margin:0 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.75}.mm-sitemap ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.mm-sitemap a{color:inherit;text-decoration:none;font-size:15px;opacity:.92}.mm-sitemap a:hover{text-decoration:underline}
@media(max-width:600px){.brand .logo{height:44px;max-width:140px}.mark .logo{height:56px}.top .logo{height:96px}.crest .logo,.hero .logo{height:96px}.rail .logo{height:84px}header a.cta{white-space:nowrap}.brand{font-size:min(1em,20px)}}`;

// Each design's own frame for the social icons: shape, fill, line and hover, from its accent (brand) colour.
function socialCss(key, brand) {
  const ink = inkOn(brand);
  const base = `.soc-row{display:inline-flex;flex-wrap:wrap;align-items:center;gap:10px}.soc{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;text-decoration:none;color:inherit;transition:transform .15s,background-color .15s,color .15s,box-shadow .15s}.soc svg{width:20px;height:20px;display:block}.soc:hover{transform:translateY(-2px)}.c-line:has(.soc-row){align-items:center}.soc:focus-visible{outline:2px solid currentColor;outline-offset:3px}@media(prefers-reduced-motion:reduce){.soc{transition:none}.soc:hover{transform:none}}`;
  const own = {
    // warm and classic: thin ring in the accent, fills on hover
    trattoria: `.soc-trattoria .soc{border:1.5px solid ${brand};border-radius:50%;color:${brand}}.soc-trattoria footer .soc{color:inherit;border-color:currentColor}.soc-trattoria .soc:hover{background:${brand};color:${ink}}`,
    // modern split: solid rounded squares
    bistro: `.soc-bistro .soc{background:${brand};color:${ink};border-radius:10px}.soc-bistro .soc:hover{box-shadow:0 6px 16px rgba(0,0,0,.2)}`,
    // dark and loud: square outline with an accent glow
    night: `.soc-night .soc{border:2px solid ${brand};color:${brand};border-radius:4px;box-shadow:0 0 10px color-mix(in srgb,${brand} 45%,transparent)}.soc-night .soc:hover{background:${brand};color:${ink};box-shadow:0 0 18px ${brand}}`,
    // hand-made: dashed chalk circle
    farmhouse: `.soc-farmhouse .soc{border:2px dashed currentColor;border-radius:50%;opacity:.9}.soc-farmhouse .soc:hover{border-style:solid;opacity:1}`,
    // quiet and refined: bare thin glyphs, wide spacing, a hairline under on hover
    fine: `.soc-fine .soc-row{gap:22px}.soc-fine .soc{width:28px;height:32px;color:${brand};border-bottom:1px solid transparent}.soc-fine footer .soc{color:inherit}.soc-fine .soc svg{width:18px;height:18px}.soc-fine .soc:hover{transform:none;border-bottom-color:currentColor}`,
    // bright and friendly: solid circles
    fresh: `.soc-fresh .soc{background:${brand};color:${ink};border-radius:50%}.soc-fresh .soc:hover{box-shadow:0 0 0 4px color-mix(in srgb,${brand} 30%,transparent)}`,
    // playful pastel: soft blobs, a little tilt
    pop: `.soc-pop .soc{background:color-mix(in srgb,${brand} 22%,#fff);color:${brand};border-radius:42% 58% 55% 45%/50% 45% 55% 50%}.soc-pop .soc:hover{transform:rotate(-8deg) scale(1.08);background:${brand};color:${ink}}`,
    // relaxed coastal: outlined rounded squares
    coastal: `.soc-coastal .soc{border:1.5px solid currentColor;border-radius:12px}.soc-coastal .soc:hover{background:${brand};border-color:${brand};color:${ink}}`,
    // bar sign: gold badges with a double ring
    taproom: `.soc-taproom .soc{background:${brand};color:${ink};border-radius:50%;box-shadow:0 0 0 2px ${ink},0 0 0 4px ${brand}}.soc-taproom .soc-row{gap:16px;padding:4px}`,
    // Noren: small vermilion seal squares, slightly askew
    studio: `.soc-studio .soc{background:${brand};color:${ink};border-radius:6px;transform:rotate(-4deg)}.soc-studio .soc:hover{transform:rotate(0) scale(1.06)}`,
    // cocktail lounge: thin brass diamonds
    lounge: `.soc-lounge .soc{border:1px solid ${brand};color:${brand};transform:rotate(45deg);width:34px;height:34px;margin:4px}.soc-lounge .soc svg{transform:rotate(-45deg)}.soc-lounge .soc:hover{background:${brand};color:${ink};transform:rotate(45deg)}.soc-lounge .soc-row{gap:16px}`,
    // neon sign: glowing rounded tubes in the accent
    neon: `.soc-neon .soc{border:2px solid ${brand};border-radius:14px;color:#fff;box-shadow:0 0 8px ${brand},inset 0 0 6px ${brand}88}.soc-neon .soc:hover{background:${brand};color:${ink}}`
  }[key] || "";
  return base + own;
}

export { LITERALS, DESIGNS, DESIGN_KEYS, PAGES, buildDesignSite, composePage, designFor, designForStyle };
