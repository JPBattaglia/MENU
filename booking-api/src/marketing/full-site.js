// Full site (owner, Dec 5, 2026: "build the full site option ... any business site. Yes only in rep mode, no pricing,
// for me only at this point. I want to see how much can be done autonomously"). After a rep preview is made, its
// business's own website is read page by page and every page it lists in its menu is rebuilt in all 12 designs.
//
// The rep's generator page drives it one short request at a time (POST /api/website-preview/fullsite/<token>), so no
// request runs for minutes:
//   1st call   reads the home page's menu and plans the pages (one AI call): which to rebuild, in up to 4 groups
//   next calls read up to PAGES_PER_CALL pages each (one AI call per page), each written into clean blocks
//   last call  rebuilds the 12 designs with those pages, a dropdown per group and every page listed in the footer
// Rep previews only: a public visitor can't start it. Nothing here is sold (the preview bar has no checkout for it).
// Cost: about 2-4 cents of AI per page (Sonnet), so about 50 cents to $1 for a 20-page site; pages a site refuses
// to plain requests are opened in Cloudflare's browser (Workers Paid includes 10 browser hours a month).
import { generate } from "../ai/generate.js";
import { browser, decode, get, pageText, readCapped } from "./menu-link.js";

const MAX_PAGES = 24;
const MAX_GROUPS = 4;
const PAGES_PER_CALL = 3;
const SIGN_IN = /\b(log ?in|sign ?in|forgot (your )?password|reset password)\b/i;
const SKIP_PATH = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp[34]|mov)$/i;

// A page's HTML: a plain request first; when the site refuses it, or the page is drawn by JavaScript (`enough` says
// whether the HTML has what's needed), Cloudflare's browser opens it.
async function openPage(url, env, fetcher, enough) {
  let plain = null;
  try {
    const response = await get(url, fetcher, "text/html");
    if (response.ok && /text\/html/i.test(response.headers.get("content-type") || "")) {
      plain = { html: new TextDecoder().decode(await readCapped(response, 3_000_000)), url: new URL(response.url || url.toString()) };
      if (enough(plain.html)) return plain;
    }
  } catch { /* the browser next */ }
  const rendered = await browser(env, "content", { url: url.toString(), gotoOptions: { waitUntil: "networkidle2", timeout: 20000 } });
  // A short page is still that page when the browser has nothing better.
  return rendered && enough(rendered) ? { html: rendered, url } : plain || (rendered ? { html: rendered, url } : null);
}

// Same site, ignoring "www."
const sameSite = (a, b) => a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");

// The links in the site's own menu (its <nav> and <header>), or every link on the page when it has no such menu.
function menuLinks(html, base) {
  const blocks = [...String(html).matchAll(/<(nav|header)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]).join("\n");
  const source = (blocks.match(/<a\b/gi) || []).length >= 3 ? blocks : String(html);
  const seen = new Set();
  const out = [];
  for (const m of source.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try { url = new URL(decode(m[1]).trim(), base); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || !sameSite(url, base) || SKIP_PATH.test(url.pathname)) continue;
    url.hash = "";
    const key = `${url.pathname.replace(/\/+$/, "") || "/"}${url.search}`;
    if (seen.has(key)) continue;
    const label = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 80);
    if (!label) continue;
    seen.add(key);
    out.push({ label, url: url.toString() });
    if (out.length >= 150) break;
  }
  return out;
}

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    groups: {
      type: "array",
      description: `Up to ${MAX_GROUPS} groups, in the order the site's menu shows them.`,
      items: {
        type: "object",
        properties: {
          label: { type: "string", description: "The group's name, short, as the site's menu has it (e.g. Learn, Community, Services)." },
          pages: { type: "array", items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" } }, required: ["title", "url"] } }
        },
        required: ["label", "pages"]
      }
    }
  },
  required: ["groups"]
};
const PLAN_SYSTEM = `You plan the rebuild of a small organization's website in a new design. You are given the links in its current site's menu, in order (label, then address). Choose the pages worth rebuilding and group them the way the site's own menu does.
Rules:
- At most ${MAX_PAGES} pages and ${MAX_GROUPS} groups. Use the site's own menu headings as group names when it has them; otherwise make short ones.
- Leave out: the home page, the contact or directions page, About when it is a single general about page, sign-in and account pages, cart and checkout, payment and donation forms, privacy and terms, search, and duplicates.
- Page titles: short, as the site has them.
- Only use addresses from the list, exactly as given.`;

const PAGE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "The page's title, short." },
    intro: { type: "string", description: "One or two sentences introducing the page, from its own words. Empty if nothing fits." },
    blocks: {
      type: "array",
      description: "The page's content in order, at most 10 blocks.",
      items: {
        type: "object",
        properties: {
          heading: { type: "string" },
          text: { type: "string", description: "Short paragraphs separated by blank lines." },
          items: { type: "array", description: "For lists of programs, services, classes, events, people, prices or times.", items: { type: "object", properties: { name: { type: "string" }, detail: { type: "string" } }, required: ["name", "detail"] } },
          links: { type: "array", description: "Action links (register, sign up, donate, pay, a form, a download), only from LINKS ON PAGE.", items: { type: "object", properties: { label: { type: "string" }, url: { type: "string" } }, required: ["label", "url"] } }
        },
        required: ["heading", "text", "items", "links"]
      }
    }
  },
  required: ["title", "intro", "blocks"]
};
const PAGE_SYSTEM = `You rewrite one page of an organization's website for a clean new design. Keep every fact exactly as written: dates, times, prices, names, addresses, phone numbers, email addresses. Never add anything the page doesn't say. Keep its meaning and tone; make it easy to read in short paragraphs, and turn lists (programs, services, classes, events, staff, prices, times) into items. Leave out the site's menu, footer, cookie notices and anything repeated from every page. Action links only from LINKS ON PAGE, never made up, and never sign-in, log-in or password links. The intro comes from the page's own words, never about where the page sits on the site.
If the page has no real content of its own (only an error or "not available" message, a sign-in or members-only wall, or an embedded widget that didn't load), return no blocks and an empty intro.`;

// The page's own content: its text without the menu, header and footer, and the links in it.
function pageContent(html, base) {
  const main = String(html).replace(/<(nav|header|footer)\b[\s\S]*?<\/\1>/gi, " ");
  const links = [];
  const seen = new Set();
  for (const m of main.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try { url = new URL(decode(m[1]).trim(), base); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || seen.has(url.toString())) continue;
    const label = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 60);
    if (!label) continue;
    seen.add(url.toString());
    links.push({ label, url: url.toString() });
    if (links.length >= 40) break;
  }
  return { text: pageText(main).slice(0, 12000), links };
}

function slugify(title, used) {
  const base = String(title).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "page";
  let slug = base, n = 2;
  while (used.has(slug)) slug = `${base}-${n++}`;
  used.add(slug);
  return slug;
}

// Step 1: the plan. { website, groups: [{ label, slugs }], pages: [{ slug, title, url, state: "todo" }] }
async function planSite(env, website, scope, deps = {}) {
  const fetcher = deps.fetcher || fetch;
  const start = new URL(website);
  const home = await openPage(start, env, fetcher, (html) => menuLinks(html, start).length >= 3);
  if (!home) throw new Error("Their website didn't open.");
  const links = menuLinks(home.html, home.url);
  if (!links.length) throw new Error("No pages were found in their website's menu.");
  const allowed = new Map(links.map((l) => [l.url, l]));
  const result = await (deps.generate || generate)(env, { purpose: "website_full_site_plan", system: PLAN_SYSTEM, prompt: `SITE: ${home.url.hostname}\nMENU LINKS:\n${links.map((l) => `${l.label} -> ${l.url}`).join("\n")}`, schema: PLAN_SCHEMA, scope, maxTokens: 3000 });
  const used = new Set(["index", "menu", "about", "contact"]);
  const taken = new Set();
  const pages = [];
  const groups = [];
  for (const g of (result.output?.groups || []).slice(0, MAX_GROUPS)) {
    const slugs = [];
    for (const p of g?.pages || []) {
      if (pages.length >= MAX_PAGES || !allowed.has(p?.url) || taken.has(p.url)) continue;
      taken.add(p.url);
      const title = String(p.title || allowed.get(p.url).label).replace(/\s+/g, " ").trim().slice(0, 80);
      const slug = slugify(title, used);
      pages.push({ slug, title, url: p.url, state: "todo" });
      slugs.push(slug);
    }
    const label = String(g?.label || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (slugs.length && label) groups.push({ label, slugs });
  }
  if (!pages.length) throw new Error("None of their pages could be planned.");
  return { website: start.toString(), groups, pages };
}

// Step 2: one page, read and written into blocks. Throws when the page can't be read.
async function readOnePage(env, page, scope, deps = {}) {
  const fetcher = deps.fetcher || fetch;
  const target = new URL(page.url);
  const got = await openPage(target, env, fetcher, (html) => pageContent(html, target).text.length >= 200);
  if (!got) throw new Error("page didn't open");
  const { text, links } = pageContent(got.html, got.url);
  if (text.length < 40) throw new Error("page has no text");
  const allowed = new Set(links.map((l) => l.url));
  const result = await (deps.generate || generate)(env, {
    purpose: "website_full_site_page", system: PAGE_SYSTEM, scope, maxTokens: 4000, schema: PAGE_SCHEMA,
    prompt: `PAGE: ${page.title} (${got.url})\nLINKS ON PAGE:\n${links.map((l) => `${l.label} -> ${l.url}`).join("\n") || "(none)"}\n\nPAGE TEXT:\n${text}`
  });
  const out = result.output || {};
  const blocks = (out.blocks || []).slice(0, 10).map((b) => ({
    heading: String(b?.heading || "").trim(), text: String(b?.text || "").trim(),
    items: (b?.items || []).map((i) => ({ name: String(i?.name || "").trim(), detail: String(i?.detail || "").trim() })).filter((i) => i.name),
    links: (b?.links || []).filter((l) => allowed.has(l?.url) && !SIGN_IN.test(`${l.label} ${l.url}`)).map((l) => ({ label: String(l.label || "").trim(), url: l.url }))
  })).filter((b) => b.heading || b.text || b.items.length || b.links.length);
  if (!blocks.length && !String(out.intro || "").trim()) throw new Error("nothing usable on the page");
  return { slug: page.slug, title: page.title, intro: String(out.intro || "").trim(), blocks };
}

// Step 3: the finished pages and groups, as the site builder takes them (templates/common.js extraPages).
function finishedSite(site, full) {
  const done = full.pages.filter((p) => p.state === "done" && p.content);
  const ok = new Set(done.map((p) => p.slug));
  return {
    ...site,
    extra_pages: done.map((p) => p.content),
    page_groups: full.groups.map((g) => ({ label: g.label, slugs: g.slugs.filter((s) => ok.has(s)) })).filter((g) => g.slugs.length)
  };
}

export { menuLinks, pageContent, planSite, readOnePage, finishedSite, slugify, PAGES_PER_CALL, MAX_PAGES };
