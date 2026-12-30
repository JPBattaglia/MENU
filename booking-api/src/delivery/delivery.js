import { stackSizePrices } from "../producers/menu-qr/long-prices.js";
import { publicBaseUrl } from "../lib/config.js";
import { parseJsonOrNull, simplePage } from "../lib/http.js";
import { escapeHtml2 } from "../lib/util.js";
import { OCCASION_NAMES, holidayEnded } from "../checkout/holiday.js";
import { verifyLinkToken } from "../lib/links.js";
import { hasProFeatures, menuHostingState } from "../producers/menu-qr/hosting-renewal.js";
import { buildPrintMenuPdf, buildQrSheetPdf, buildTableTentPdf, buildTriFoldPdf } from "../producers/menu-qr/print-pdf.js";
import { qrPng } from "../producers/menu-qr/qr-image.js";
import { buildTvMenuHtml, qrModulesToSvg, TURN_SECONDS } from "../producers/menu-qr/tv-menu.js";
import { triFoldAsDesigned } from "../producers/menu-qr/trifold-check.js";
import { renderMenuPdf } from "../producers/menu-qr/browser-pdf.js";
import { parseMenuHtml } from "../producers/menu-care/menu-edit.js";
import { localizedMenuPage } from "../producers/menu-qr/translate.js";
import QRCode from "qrcode/lib/browser.js";
import { countMenuView, qrScanUrl } from "../marketing/menu-stats.js";

async function handleDeliveryDownload(request, env, deliverableId) {
  const url = new URL(request.url);
  const denied = () => simplePage(403, "This link has expired or isn't valid", "<p>Reply to your delivery email and we'll send fresh links.</p>");
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const payload = await verifyLinkToken(env, url.searchParams.get("t"), ["deliver", "preview"], deliverableId);
  if (!payload || payload.expired) return denied();
  const row = await env.DB.prepare(`
      SELECT d.id, d.status, d.customer_visible, a.storage_key, a.mime_type, a.original_filename
      FROM deliverables d JOIN assets a ON a.id = d.asset_id
      WHERE d.id = ? LIMIT 1
    `).bind(deliverableId).first();
  if (!row) return simplePage(404, "File not found", "<p>This file is no longer available.</p>");
  if (payload.k === "deliver" && !(row.status === "FINAL" && Number(row.customer_visible) === 1)) {
    return simplePage(404, "File not found", "<p>This file is no longer available.</p>");
  }
  const object = await env.ASSETS.get(row.storage_key);
  if (!object) return simplePage(404, "File not found", "<p>This file is no longer available.</p>");
  const filename = String(row.original_filename || "download").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 120);
  const mime = String(row.mime_type || "application/octet-stream");
  return new Response(object.body, {
    status: 200,
    headers: {
      "Content-Type": mime === "text/html" ? "text/html; charset=utf-8" : mime,
      "Content-Disposition": `${url.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"
    }
  });
}

// Finds the live menu page for a hosted slug. Returns { object, row } when it can be shown, or { response } with the
// page to show instead (offline, coming soon, not found).
async function loadHostedMenu(env, slug, { now = Date.now() } = {}) {
  const hostedUrl = `${publicBaseUrl(env)}/api/menu/${slug}`;
  // The project this address belongs to. A Holiday Menu (checkout/holiday.js) shows only its own approved page and
  // ends after its holiday; a regular menu shows the business's newest approved regular menu (Menu Care updates
  // included) and never a holiday one.
  const owner = await env.DB.prepare(`
      SELECT p0.id, p0.business_id, p0.metadata_json, b.name AS business_name, b.website_url
      FROM project_inputs pi JOIN projects p0 ON p0.id = pi.project_id LEFT JOIN businesses b ON b.id = p0.business_id
      WHERE pi.input_key = 'qr_destination' AND pi.value_text = ?
      ORDER BY p0.created_at DESC LIMIT 1
    `).bind(hostedUrl).first();
  const holiday = parseJsonOrNull(owner?.metadata_json)?.holiday_menu || null;
  if (holiday && holidayEnded(holiday.ends_on, now)) return { response: await holidayEndedPage(env, owner, holiday) };
  const row = await env.DB.prepare(`
      SELECT a.storage_key, p0.business_id
      FROM project_inputs pi
      JOIN projects p0 ON p0.id = pi.project_id
      JOIN projects p ON p.business_id = p0.business_id AND p.workflow_key IN ('MENU_QR_V1', 'MENU_CARE_V1')
      JOIN deliverables d ON d.project_id = p.id
      JOIN assets a ON a.id = d.asset_id
      WHERE pi.input_key = 'qr_destination' AND pi.value_text = ?
        AND d.deliverable_type = 'MENU_DRAFT' AND d.status = 'FINAL' AND d.customer_visible = 1
        AND (p.id = p0.id OR (json_extract(COALESCE(p0.metadata_json, '{}'), '$.holiday_menu') IS NULL
          AND json_extract(COALESCE(p.metadata_json, '{}'), '$.holiday_menu') IS NULL))
      ORDER BY d.delivered_at DESC, d.version DESC
      LIMIT 1
    `).bind(hostedUrl).first();
  // Without Menu Care the menu goes offline 30 days after its first year (owner decision Oct 28, 2026). Nothing is
  // deleted: adding Menu Care brings it back at this same address. Holiday Menus have no hosting year.
  let state = null;
  if (row?.business_id && !holiday) {
    state = await menuHostingState(env, row.business_id).catch(() => ({ live: true }));
    if (!state.live) {
      return { response: simplePage(200, "This menu isn't available right now",
        `<p>This online menu is currently offline. Please ask a member of staff for a menu.</p><p style="font-size:14px">Is this your business? Reply to any email from Menu-Made, or sign in to <a href="${publicBaseUrl(env)}/account.html">your account</a>, to bring your menu back with MΞNU Plus at this same address and QR code.</p>`) };
    }
  }
  const object = row ? await env.ASSETS.get(row.storage_key) : null;
  if (!object) {
    return {
      response: owner
        ? simplePage(200, "Menu coming soon", "<p>This menu is being prepared. Please check back shortly.</p>")
        : simplePage(404, "Menu not found", "<p>This menu link isn't active.</p>")
    };
  }
  return { object, row, hostedUrl, holiday, freePlan: state?.reason === "free_plan" };
}

// Free plan (stage 15, owner Nov 14, 2026): 'a small "Made with MΞNU" badge' on the live menu. Added when the page is
// served, so the owner's own edits never lose it and it goes away by itself once a paid year or plan covers the menu.
const MADE_WITH = `<style>.mm-made-with{display:block;width:max-content;margin:28px auto 22px;padding:7px 14px;border-radius:999px;background:#003344;color:#fff;font:600 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-decoration:none;letter-spacing:.02em}.mm-made-with b{color:#00d6e6;font-weight:800}</style><a class="mm-made-with" href="https://menu-made.com/online-menu?ref=badge">Made with <b>MΞNU</b>: get yours free</a>`;
// The print set and the TV menu are paid (owner, Nov 14, 2026: "Paid unlocks ... the print set").
const paidOnlyPage = (found) => simplePage(200, "Comes with MΞNU Plus",
  `<p>The print menu, tri-fold to-go menu, table tent and TV menu come with MΞNU Plus or any paid plan. <a href="${escapeHtml2(found.hostedUrl)}">Open the online menu</a>.</p><p style="font-size:14px">Is this your business? Sign in to <a href="https://menu-made.com/account.html">your account</a> to add MΞNU Plus.</p>`);
// The tri-fold comes with MΞNU Pro and Max (the table tent with every plan since Dec 29, 2026); a Holiday Menu always has it.
const proOnlyPage = (found) => simplePage(200, "Comes with MΞNU Pro",
  `<p>The tri-fold to-go menu comes with MΞNU Pro or Max. <a href="${escapeHtml2(found.hostedUrl)}">Open the online menu</a> or <a href="${escapeHtml2(found.hostedUrl)}/print.pdf">the print menu</a>.</p><p style="font-size:14px">Is this your business? Sign in to <a href="https://menu-made.com/account.html">your account</a> to move to MΞNU Pro.</p>`);
const PRO_FORMATS = new Set(["tri-fold.pdf"]);
const withBadge = (html) => html.includes("</body>") ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, () => `${MADE_WITH}\n</body>`) : `${html}${MADE_WITH}`;

// After its holiday a Holiday Menu's address (and QR code) says so, and points to the business's regular menu with
// us if it has one, otherwise to its website.
async function holidayEndedPage(env, owner, holiday) {
  const regular = await env.DB.prepare(`
      SELECT pi.value_text FROM project_inputs pi JOIN projects p ON p.id = pi.project_id
      WHERE p.business_id = ? AND p.workflow_key = 'MENU_QR_V1' AND pi.input_key = 'qr_destination'
        AND json_extract(COALESCE(p.metadata_json, '{}'), '$.holiday_menu') IS NULL
        AND EXISTS (SELECT 1 FROM deliverables d WHERE d.project_id = p.id AND d.deliverable_type = 'MENU_DRAFT' AND d.status = 'FINAL' AND d.customer_visible = 1)
      ORDER BY p.created_at DESC LIMIT 1
    `).bind(owner.business_id).first().catch(() => null);
  const website = /^https?:\/\//i.test(String(owner.website_url || "")) ? owner.website_url : null;
  const link = regular?.value_text || website;
  const name = escapeHtml2(owner.business_name || "This business");
  const what = OCCASION_NAMES[holiday.occasion] || "holiday";
  return simplePage(200, `The ${what} menu has ended`,
    `<p>${name}'s ${escapeHtml2(what)} menu has ended. Thank you for celebrating with us.</p>${link ? `<p><a href="${escapeHtml2(link)}">${regular ? "See our menu" : "Visit our website"}</a></p>` : "<p>Please ask a member of staff for today's menu.</p>"}`);
}

// Public menu page that each QR code opens. Shows the approved menu only; before approval, a holding page.
async function handleHostedMenu(request, env, slug) {
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const found = await loadHostedMenu(env, slug);
  if (found.response) return found.response;
  // Owner stats (stage 15, Nov 17, 2026): one view, and a QR scan when the code's ?s=qr came with it.
  await countMenuView(env, found.row.business_id, request);
  // Translated menus (stage 15, paid plans only): language links at the top, ?lang=<code> for the translated page.
  const lang = new URL(request.url).searchParams.get("lang");
  const page = stackSizePrices(await found.object.text());
  const html = await localizedMenuPage(env, { html: found.freePlan ? withBadge(page) : page, businessId: found.row.business_id, lang, hostedUrl: found.hostedUrl });
  // Search engines (owner, Dec 28, 2026): a live menu can be found on Google, under its plain address (or its
  // translated one), never the ?s=qr one. A Holiday Menu ends after its holiday, so it stays out.
  const translated = lang && /<html[^>]*\blang="([^"]+)"/.exec(html)?.[1]?.toLowerCase() === lang.toLowerCase();
  const canonical = translated ? `${found.hostedUrl}?lang=${encodeURIComponent(lang)}` : found.hostedUrl;
  return new Response(html, {
    status: 200,
    headers: {
      ...(found.holiday ? { "X-Robots-Tag": "noindex" } : { "Link": `<${canonical}>; rel="canonical"` }),
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"
    }
  });
}

// Print-ready PDFs of the same live menu, each with a QR code back to it (owner, Nov 5, 2026: part of Online
// Menu + QR): print.pdf (letter), tri-fold.pdf and table-tent.pdf. Built from the current menu page, so Menu Care
// updates reach them too. Each version is drawn once and kept in R2 next to the page it was made from.
const PRINT_FORMATS = {
  "print.pdf": { build: buildPrintMenuPdf, cache: "print-v7", file: "menu", what: "print PDF" },
  "tri-fold.pdf": { build: buildTriFoldPdf, cache: "tri-fold-v3", file: "tri-fold-menu", what: "tri-fold", tooLong: true },
  "table-tent.pdf": { build: buildTableTentPdf, cache: "table-tent-v5", file: "table-tent", what: "table tent" }
};

// One print format of a menu page. First choice: the page itself printed by a browser, so the PDF matches the chosen
// design exactly (browser-pdf.js). Otherwise the drawn version (print-pdf.js), which carries the design's colors.
// Returns { bytes, exact }; bytes is null when the format can't be made for this menu.
//   - A tri-fold is printed by the browser only when the drawn planner fits the menu on the three inside panels at
//     9.5pt or more; a longer menu keeps the drawn layout (which can use the flap) or is refused as too long.
async function buildPrintFormat(env, format, { pageHtml, parsed, qrUrl }) {
  const spec = PRINT_FORMATS[format];
  // The printed code opens the menu with ?s=qr (owner stats); the address printed under it stays the plain one.
  const qrModules = QRCode.create(qrScanUrl(qrUrl, env), { errorCorrectionLevel: "M" }).modules;
  const input = parsed ? { ...parsed, qrModules, qrUrl } : null;
  let browser = true;
  if (format === "tri-fold.pdf") {
    const plan = input ? await buildTriFoldPdf({ ...input, planOnly: true }) : null;
    if (!plan) return { bytes: null, exact: false };
    browser = triFoldAsDesigned(plan);
  }
  if (browser) {
    const bytes = await renderMenuPdf(env, format, { pageHtml, qrSvg: qrModulesToSvg(qrModules), qrUrl });
    if (bytes) return { bytes, exact: true };
  }
  return { bytes: input ? await spec.build(input) : null, exact: false };
}

async function parseHosted(found) {
  try {
    return parseMenuHtml(await found.object.text());
  } catch {
    return null;
  }
}

async function handleHostedMenuPdf(request, env, slug, format = "print.pdf") {
  const spec = PRINT_FORMATS[format];
  if (!spec) return simplePage(404, "Not found", "<p>This page doesn't exist.</p>");
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const found = await loadHostedMenu(env, slug);
  if (found.response) return found.response;
  if (found.freePlan) return paidOnlyPage(found);
  if (PRO_FORMATS.has(format) && !found.holiday && !await hasProFeatures(env, found.row.business_id).catch(() => true)) return proOnlyPage(found);
  const pdfHeaders = {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${slug}-${spec.file}.pdf"`,
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff"
  };
  // Two saved copies per version: the browser-made one ("x", exact) and the drawn one. A drawn copy saved while the
  // browser was unavailable is only served for an hour before the browser is tried again.
  const cacheKey = `${found.row.storage_key}.${spec.cache}.pdf`;
  const exactKey = `${found.row.storage_key}.${spec.cache}x.pdf`;
  const exactCopy = await env.ASSETS.get(exactKey);
  if (exactCopy) return new Response(exactCopy.body, { status: 200, headers: pdfHeaders });
  const cached = await env.ASSETS.get(cacheKey);
  const fresh = cached && (!env.BROWSER || Date.now() - new Date(cached.uploaded || 0).getTime() < 3600000);
  if (fresh) return new Response(cached.body, { status: 200, headers: pdfHeaders });
  let pageHtml = "";
  let parsed = null;
  try { pageHtml = await found.object.text(); parsed = parseMenuHtml(pageHtml); } catch { parsed = null; }
  const made = parsed ? await buildPrintFormat(env, format, { pageHtml, parsed, qrUrl: found.hostedUrl }) : { bytes: null };
  const bytes = made.bytes;
  if (!bytes) {
    const reason = spec.tooLong
      ? `This menu is too long to fit a tri-fold at a readable size. <a href="${found.hostedUrl}/print.pdf">The print PDF</a> fits any length.`
      : `This menu can't be turned into a ${spec.what} automatically. <a href="${found.hostedUrl}">Open the online menu</a>, or reply to any email from Menu-Made and we'll make it for you.`;
    return simplePage(200, "Print version not available", `<p>${reason}</p>`);
  }
  await env.ASSETS.put(made.exact ? exactKey : cacheKey, bytes, { httpMetadata: { contentType: "application/pdf" } }).catch(() => {});
  return new Response(bytes, { status: 200, headers: pdfHeaders });
}

// The same four formats before the menu is live (owner, Nov 12, 2026: "I need to preview and approve ALL items"):
// built from the newest menu draft waiting for approval, with the QR code the live menu will have. Reached only
// from the owner's signed approval link (approvals.js); never cached, so a redone draft shows at once.
async function handleDraftFormat(request, env, projectId, format) {
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const draft = await env.DB.prepare(`
      SELECT a.storage_key FROM deliverables d JOIN assets a ON a.id = d.asset_id
      WHERE d.project_id = ? AND d.deliverable_type = 'MENU_DRAFT' AND d.status != 'SUPERSEDED' ORDER BY d.version DESC LIMIT 1`).bind(projectId).first();
  const object = draft?.storage_key ? await env.ASSETS.get(draft.storage_key) : null;
  if (!object) return simplePage(404, "No draft to show", "<p>This order has no menu draft waiting. Open your newest approval email.</p>");
  const destination = (await env.DB.prepare(`SELECT value_text FROM project_inputs WHERE project_id = ? AND input_key = 'qr_destination' LIMIT 1`).bind(projectId).first())?.value_text;
  const qrUrl = typeof destination === "string" && /^https?:\/\//.test(destination) ? destination : "https://menu-made.com";
  let parsed = null;
  let pageHtml = "";
  try { pageHtml = await object.text(); parsed = parseMenuHtml(pageHtml); } catch { parsed = null; }
  const cant = (what) => simplePage(200, "Not available for this menu", `<p>This menu can't be turned into a ${what} automatically, so the buyer will not get one. The online menu and QR code are not affected.</p>`);
  if (format === "tv") {
    if (!parsed) return cant("TV screen");
    const here = new URL(request.url);
    const page = Number(here.searchParams.get("p")) || 1;
    // The approval link's own query (its signature) is kept; only the screen number changes.
    const pageHref = (n) => { const to = new URL(here); to.searchParams.set("p", String(n)); return to.pathname + to.search; };
    const screen = buildTvMenuHtml({ ...parsed, qrSvg: qrModulesToSvg(QRCode.create(qrScanUrl(qrUrl, env), { errorCorrectionLevel: "M" }).modules), page, pageHref });
    return new Response(screen.html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
      ...(screen.pages > 1 ? { "Refresh": `${TURN_SECONDS}; url=${pageHref(screen.page % screen.pages + 1)}` } : {}),
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src https://menu-made.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" } });
  }
  const spec = PRINT_FORMATS[format];
  if (!spec) return simplePage(404, "Not found", "<p>This page doesn't exist.</p>");
  const bytes = parsed ? (await buildPrintFormat(env, format, { pageHtml, parsed, qrUrl })).bytes : null;
  if (!bytes) return spec.tooLong
    ? simplePage(200, "Too long for a tri-fold", "<p>This menu is too long to fit a tri-fold at a readable size, so the buyer will be pointed to the print PDF instead, which fits any length.</p>")
    : cant(spec.what);
  return new Response(bytes, { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="draft-${spec.file}.pdf"`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" } });
}

// Menu screen for a TV running a browser. Long menus rotate through screens with a Refresh header (no scripts);
// a single screen reloads every 5 minutes so Menu Care changes appear by themselves.
async function handleHostedMenuTv(request, env, slug) {
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const found = await loadHostedMenu(env, slug);
  if (found.response) return found.response;
  if (found.freePlan) return paidOnlyPage(found);
  const parsed = await parseHosted(found);
  if (!parsed) {
    return simplePage(200, "Menu screen not available", `<p>This menu can't be shown as a TV screen automatically. <a href="${found.hostedUrl}">Open the online menu</a>.</p>`);
  }
  const page = Number(new URL(request.url).searchParams.get("p")) || 1;
  const qrSvg = qrModulesToSvg(QRCode.create(qrScanUrl(found.hostedUrl, env), { errorCorrectionLevel: "M" }).modules);
  const tvUrl = `${found.hostedUrl}/tv`;
  const screen = buildTvMenuHtml({ ...parsed, qrSvg, page, pageHref: (n) => `${tvUrl}?p=${n}` });
  const refresh = screen.pages > 1 ? `${TURN_SECONDS}; url=${tvUrl}?p=${screen.page % screen.pages + 1}` : `300; url=${tvUrl}`;
  return new Response(screen.html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "Refresh": refresh,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src https://menu-made.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }
  });
}

// The live menu's QR code in forms anyone can use (owner, Nov 12, 2026): qr.png (an image that opens, prints and
// pastes anywhere, and shows in the delivery email) and qr.pdf (one letter page, ready to print). Made from the menu's
// own address on request (with ?s=qr since Nov 17, 2026, so scans count in the owner's stats); cached for a day.
async function handleHostedMenuQr(request, env, slug, kind) {
  if (!env.DB || !env.ASSETS) return simplePage(503, "Temporarily unavailable", "<p>Please try again in a minute.</p>");
  const found = await loadHostedMenu(env, slug);
  if (found.response) return found.response;
  const modules = QRCode.create(qrScanUrl(found.hostedUrl, env), { errorCorrectionLevel: "M" }).modules;
  const download = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
  if (kind === "png") {
    const bytes = await qrPng(modules);
    return new Response(bytes, { status: 200, headers: { "Content-Type": "image/png", "Content-Disposition": `${download}; filename="${slug}-qr-code.png"`, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  }
  const parsed = await parseHosted(found);
  const bytes = await buildQrSheetPdf({ businessName: parsed?.businessName || "", subtitle: parsed?.subtitle || "", qrModules: modules, qrUrl: found.hostedUrl });
  return new Response(bytes, { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download}; filename="${slug}-qr-code.pdf"`, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}

export { handleDraftFormat,
  handleHostedMenuQr,
  handleDeliveryDownload,
  handleHostedMenu,
  handleHostedMenuPdf,
  handleHostedMenuTv
};
