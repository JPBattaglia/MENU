// Print layouts made from the menu page itself (owner, Nov 12, 2026: the PDFs "should all match the exact same style
// and theme as the online menu that was chosen"). Each takes the stored menu page, keeps its own stylesheet, so the
// design's colors, fonts, pattern and decorations come along unchanged, and lays the same header and sections out
// for paper. A headless browser turns the result into a PDF (browser-pdf.js); print-pdf.js stays as the fallback.
//   buildPrintHtml(format, { pageHtml, qrSvg, qrUrl }) -> string | null
//   format: "print.pdf" (letter, as many pages as needed) | "tri-fold.pdf" (letter landscape, two sides)
//           | "table-tent.pdf" (letter, folds across the middle)
// Returns null when the page is not one buildDesignedMenuHtml made.
import { escapeHtml2 } from "../../lib/util.js";
import { stackSizePrices } from "./long-prices.js";

const pick = (html, re) => re.exec(html)?.[0] || "";

function parts(pageHtml) {
  const html = String(pageHtml || "");
  const head = pick(html, /<head>[\s\S]*?<\/head>/);
  const header = pick(html, /<header>[\s\S]*?<\/header>/);
  // After the dishes come the diet mark key, the allergen chart and the notes, each only when the menu has it. Until
  // Dec 15, 2026 a key or chart here made this return null, so menus with diet marks printed in the plain layout.
  const content = pick(html, /<section class="menu-content"[\s\S]*<\/section>(?=\s*(?:<p class="(?:tag-key|notes)">|<details class="allergen-chart">|<\/main>))/);
  const key = pick(html, /<p class="tag-key">[\s\S]*?<\/p>/);
  const notes = pick(html, /<p class="notes">[\s\S]*?<\/p>/);
  if (!head || !header || !content) return null;
  return { head, header, content, key, notes };
}

// Shared by every layout: exact colors on paper, no section links, nothing split awkwardly.
const BASE = `
  html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; }
  .jump { display: none !important; }
  .menu-section { scroll-margin-top: 0; }
  li, h2, .notes, .scan { break-inside: avoid; }
  ul { column-count: auto !important; }   /* Gazette's own two columns are for screens; paper has its columns already */
  h2 { break-after: avoid; }
  .scan svg { display: block; background: #fff; fill: #000; }
  .scan b { color: var(--primary); }
  .scan small, .by { color: var(--muted); }
  .by { font-size: 7pt; letter-spacing: .04em; }
  .tag-key { break-inside: avoid; }
  header h1 { overflow-wrap: anywhere; }`;

const link = (qrUrl) => escapeHtml2(String(qrUrl || "").replace(/^https?:\/\//, ""));

// Letter pages: the menu page as it is, in two columns, with the QR code at the end.
function printPage({ head, header, content, key, notes }, qrSvg, qrUrl) {
  // A design with a ruled frame keeps it, close to the paper's edge; the page's own side margins are not added twice.
  const framed = /outline-offset: 5px/.test(head);
  const box = framed
    ? "main { max-width: none; margin: 0.12in 0.38in 0.38in !important; padding: 0.12in 0.3in 0.22in !important; }"
    : "main { max-width: none; padding: 0 0.5in 0.32in; }";
  return `<!doctype html>
<html lang="en">
${head.replace("</head>", `<style>${BASE}
  @page { size: letter; margin: 0; }
  body { font-size: var(--fs, 11.5px) !important; width: 8.5in; min-height: 11in; }
  header { padding: 20px 0.5in 12px !important; }
  header img { max-height: 76px; margin-bottom: 8px; }
  h1 { font-size: 34px !important; }
  header p { margin-top: 4px; }
  ${box}
  .menu-content { column-count: 2; column-gap: 0.4in; }
  .menu-section:first-child { padding-top: .5em; }
  main, .menu-content, li, .row { font-size: 1em; }
  .menu-section { padding-top: 1.4em; }
  h2 { font-size: 1.3em !important; margin-bottom: .5em; padding-bottom: .4em; }
  li { padding-top: .5em; padding-bottom: .5em; }
  ul { grid-template-columns: 1fr !important; gap: .6em; }
  .desc { font-size: .88em !important; margin-top: .15em; }
  .scan .notes { margin: 0 0 6px; padding: .7em .9em; font-size: .88em; text-align: left; }
  .scan .tag-key { margin: 0 0 8px; gap: 3px 10px; font-size: 9.5px; }
  .scan .tag-key abbr { font-size: 8px; min-width: 16px; padding: 0 4px; }
  .scan .tag-key .key-note { font-size: 9px; }
  .scan .left { flex: 1; min-width: 0; margin-right: 0.3in; text-align: left; }
  .scan { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--rule); text-align: right; }
  .scan svg { width: 0.95in; height: 0.95in; flex: none; }
  .scan b { display: block; font-size: 12px; }
  .scan small { display: block; font-size: 8.5px; margin-top: 3px; }
  .scan .by { display: block; }
  header img, header:has(h1.name-hidden) img { max-height: 0.95in; }
  body.one { min-height: 0; }
  body.one .leaf { overflow: hidden; display: flex; flex-direction: column; }
  body.one main { flex: 1; display: flex; flex-direction: column; }
  body.one .menu-content { margin-top: auto; margin-bottom: auto; }
  body.one .scan { margin-top: 14px; }
  /* More than one page (owner, Nov 12, 2026: "Menu's that are multiple pages need to be spaced out better"): each
     sheet is its own page with its own frame and margins; sections are kept whole where they fit, split between
     columns with a "continued" heading where they don't, and the last page's two columns end level. */
  body.multi { min-height: 0; }
  body.multi .leaf { display: none; }
  .sheet { position: relative; height: 11in; overflow: hidden; display: flex; flex-direction: column; break-after: page; }
  .sheet:last-child { break-after: auto; }
  .sheet > main { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .sheet + .sheet > main { ${framed ? "margin-top: 0.38in !important;" : "padding-top: 0.5in;"} }
  .cols { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 0.4in; align-items: start; overflow: hidden; }
  .cols > .menu-content.col { width: auto; min-width: 0; max-width: none; margin: 0; column-count: 1 !important; display: block !important; counter-reset: none; }
  .book { counter-reset: mm-section; }
  .menu-section.cont-piece, .menu-section.cont-piece h2 { counter-increment: none !important; }
  .sheet .scan { flex: none; }
  h2 .cont { font-size: .7em; letter-spacing: .04em; opacity: .75; text-transform: none; }
  .pnum { position: absolute; left: 0; right: 0; bottom: 0.13in; text-align: center; font-size: 8px; letter-spacing: .08em; color: var(--muted); }
</style></head>`)}
<body>
  <div class="leaf">
  ${header}
  <main>
    ${content}
    <div class="scan"><div class="left">${key}${notes}<span class="by">Menu by MENU-MADE</span></div><div><b>${qrSvg ? "Scan for our menu online" : "See our menu online"}</b><small>${link(qrUrl)}</small></div>${qrSvg}</div>
  </main>
  </div>
  <script>
    // A short menu gets the largest type that still fits one page; a long one is laid out page by page.
    // Measured at the paper's own width (body is 8.5in wide whatever window the browser has) and measured again
    // once the logo has loaded: before that the logo has no height, the type was chosen too large and the page
    // ran onto a second sheet (owner, Nov 12, 2026: "still bleeding onto a second page ... it could be the logo").
    (function () {
      var body = document.body, leaf = document.querySelector(".leaf"), end = document.querySelector(".scan");
      var header = leaf.querySelector("header"), main0 = leaf.querySelector("main"), content = main0.querySelector(".menu-content");
      var src = Array.prototype.slice.call(content.children).filter(function (el) { return el.classList.contains("menu-section"); });
      var items = src.map(function (sec) { return Array.prototype.slice.call(sec.querySelectorAll("ul > li")); });
      var book = null, pages = [], p = null, withScan = false, sheet = 0;

      function restore() {
        if (book) { book.remove(); book = null; }
        leaf.insertBefore(header, leaf.firstChild);
        main0.appendChild(end);
        body.className = ""; leaf.style.height = "";
      }
      function onePage() {
        var page = sheet - 20;
        function height() { return end.getBoundingClientRect().bottom - leaf.getBoundingClientRect().top + 34; }
        for (var s = 19; s >= 9.5; s -= 0.5) { body.style.setProperty("--fs", s + "px"); if (height() <= page) { body.className = "one"; leaf.style.height = sheet + "px"; return true; } }
        return false;
      }

      function newPage() {
        var sh = document.createElement("div"); sh.className = "sheet"; sh.style.height = sheet + "px";
        if (!pages.length) sh.appendChild(header);
        var m = main0.cloneNode(false), cols = document.createElement("div"); cols.className = "cols";
        var a = content.cloneNode(false), b = content.cloneNode(false);
        a.removeAttribute("aria-label"); b.removeAttribute("aria-label");
        a.classList.add("col"); b.classList.add("col");
        cols.appendChild(a); cols.appendChild(b); m.appendChild(cols); sh.appendChild(m); book.appendChild(sh);
        if (withScan) m.appendChild(end);
        p = { sh: sh, m: m, cols: cols, col: [a, b], ci: 0, limit: Infinity, pieces: [] };
        pages.push(p);
      }
      function room() { return Math.min(p.cols.clientHeight, p.limit); }
      function fits() { return p.col[p.ci].offsetHeight <= room() + 0.5; }
      function next() { if (p.ci === 0) p.ci = 1; else newPage(); }
      function piece(i, from) {
        var sec = src[i].cloneNode(false), h = src[i].querySelector("h2").cloneNode(true), ul = src[i].querySelector("ul").cloneNode(false);
        sec.removeAttribute("id"); sec.removeAttribute("aria-labelledby"); h.removeAttribute("id");
        if (from > 0) { sec.classList.add("cont-piece"); var c = document.createElement("span"); c.className = "cont"; c.textContent = " (continued)"; h.appendChild(c); }
        sec.appendChild(h); sec.appendChild(ul); p.col[p.ci].appendChild(sec);
        p.pieces.push({ i: i, from: from });
        return { sec: sec, ul: ul };
      }
      function drop(x) { x.sec.remove(); p.pieces.pop(); }
      function whole(i, from) {
        var x = piece(i, from);
        for (var k = from; k < items[i].length; k++) x.ul.appendChild(items[i][k].cloneNode(true));
        if (fits()) return true;
        drop(x); return false;
      }
      function flow(list) {
        list.forEach(function (u) {
          var i = u.i, k = u.from, n = items[i].length, guard = 0;
          if (whole(i, k)) return;
          // Move the whole section to the next column when little is left here or the section is short.
          if (p.col[p.ci].children.length) {
            var free = (room() - p.col[p.ci].offsetHeight) / room();
            if (free < 0.3 || n - k <= 5) { next(); if (whole(i, k)) return; }
          }
          // Otherwise split it between columns, at least two dishes under each heading.
          while (k < n && guard++ < 400) {
            var x = piece(i, k), placed = 0;
            while (k < n) {
              var li = items[i][k].cloneNode(true); x.ul.appendChild(li);
              if (!fits()) { li.remove(); break; }
              k++; placed++;
            }
            var left = n - k;
            if (placed && left === 1 && placed > 2) { x.ul.lastChild.remove(); k--; placed--; left = 2; }
            if (placed < 2 && left > 0 && p.col[p.ci].children.length > 1) { k -= placed; drop(x); next(); continue; }
            if (!placed) { drop(x); if (!p.col[p.ci].children.length) { x = piece(i, k); x.ul.appendChild(items[i][k].cloneNode(true)); k++; } next(); continue; }
            if (k < n) next();
          }
        });
      }
      function lastUnits(page) {
        var seen = {}, list = [];
        page.pieces.forEach(function (u) { if (!seen[u.i]) { seen[u.i] = 1; list.push({ i: u.i, from: u.from }); } });
        return list;
      }
      function refill(index, units, limit) {
        while (pages.length > index + 1) pages.pop().sh.remove();
        p = pages[index];
        if (withScan) p.m.appendChild(end);
        p.col[0].innerHTML = ""; p.col[1].innerHTML = ""; p.ci = 0; p.limit = limit; p.pieces = [];
        flow(units);
      }
      function layout(size, balance) {
        body.style.setProperty("--fs", size + "px");
        if (book) book.remove();
        book = document.createElement("div"); book.className = "book"; body.appendChild(book);
        pages = []; withScan = false; newPage();
        flow(src.map(function (_, i) { return { i: i, from: 0 }; }));
        // The QR code and notes close the last page; its columns are then shortened until they end level.
        withScan = true;
        var last = pages.length - 1, units = lastUnits(pages[last]);
        refill(last, units, Infinity);
        if (balance && pages.length === last + 1) {
          var lo = 40, hi = pages[last].cols.clientHeight;
          for (var step = 0; step < 9 && hi - lo > 6; step++) {
            var mid = (lo + hi) / 2;
            refill(last, units, mid);
            if (pages.length === last + 1) hi = mid; else lo = mid;
          }
          refill(last, units, hi);
        }
        return pages.length;
      }
      function fit() {
        restore();
        sheet = 11 * 96 - (body.offsetHeight - body.clientHeight);
        if (onePage()) return;
        body.className = "multi";
        // As few pages as the menu needs at the reading size, then the largest type that still fits that many,
        // so the pages are full instead of the last one nearly empty.
        var count = layout(11.5, false), best = 11.5;
        for (var s = 15; s > 11.5; s -= 0.5) { if (layout(s, false) <= count) { best = s; break; } }
        layout(best, true);
        pages.forEach(function (page, n) { var t = document.createElement("div"); t.className = "pnum"; t.textContent = "Page " + (n + 1) + " of " + pages.length; page.sh.appendChild(t); });
      }
      fit();
      window.addEventListener("load", fit);
      if (document.fonts && /@font-face/.test(document.head.innerHTML)) document.fonts.ready.then(fit);
      Array.prototype.forEach.call(document.images, function (img) { if (!img.complete) img.addEventListener("load", fit); });
    })();
  </script>
</body>
</html>`;
}

// Tri-fold: outside = flap (notes and the diet mark key) | back (QR code) | cover (the page header); inside = the menu in three panels.
// The type is the largest that fits the three panels; the script finds it in the browser, where the real fonts are.
// A longer menu runs on to the flap as a fourth panel (owner, Dec 16, 2026: "Is there a way to get more onto the
// trifold? maybe the back page or something?"): when three panels would need type under 9.5px, four are tried, and if
// that gives larger type the last panel's dishes (the end of the menu) go on the flap, the panel folded inside, and
// the notes and key move under the QR code. The drawn tri-fold (print-pdf.js) uses the flap the same way.
function triFold({ head, header, content, key, notes }, qrSvg, qrUrl) {
  // The chalkboard's wooden frame belongs to each side of the sheet, not to the scrolling page.
  const frame = /border: 16px ridge/.test(head) ? `
  .sheet { border: 14px ridge #74492a; box-shadow: inset 0 0 0 3px #3a2414, inset 0 0 70px rgba(0,0,0,.55); }
  .panel { width: calc(100% / 3); height: 100%; }` : "";
  const note = notes.replace(/^<p class="notes">/, "").replace(/<\/p>$/, "");
  // Corner Café's awning is the page header's background. On the cover panel alone it was a stub in one corner of the
  // sheet, cut mid-stripe at the fold (owner, Dec 16, 2026: "trifold in cornercafe isn't working right"). It now runs
  // along the top of the whole outside, across all three panels, as one awning.
  const stripes = /header \{ background: (radial-gradient\(circle at 50% 0[^;]*?), var\(--paper\); padding: 22px 20px 20px; \}/.exec(head)?.[1];
  const awning = stripes ? `
  .outside { background: ${stripes}, var(--paper); }
  .cover header { background: none !important; }
  .cover header::before { display: none !important; }
  .flap.more main { padding-top: 0.8in; }` : "";
  return `<!doctype html>
<html lang="en">
${head.replace("</head>", `<style>${BASE}
  @page { size: 11in 8.5in; margin: 0; }
  .sheet { width: 11in; height: 8.5in; display: flex; overflow: hidden; break-after: page; }
  .panel { width: calc(11in / 3); height: 8.5in; padding: 0.36in; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .cover { padding: 0; }
  .cover header { width: 100%; height: 100%; max-width: none !important; display: flex !important; flex-direction: column; align-items: center; justify-content: center; padding: 0.36in !important; margin: 0 !important; border-radius: 0 !important; }
  .cover header img { max-width: 80%; max-height: 1.7in; }
  .cover h1 { font-size: 30px !important; }
  .extra p { margin: 0; font-size: 13px; line-height: 1.5; font-style: italic; color: var(--ink); }
  .extra p::before, .extra p::after { content: ""; display: block; width: 60px; height: 1.5px; margin: 16px auto; background: var(--accent); }
  .extra .tag-key { justify-content: center; gap: 5px 12px; margin-top: 8px; font-size: 11px; font-style: normal; color: var(--muted); }
  .extra .tag-key::before, .extra .tag-key::after { display: none; }
  .extra .tag-key .key-note { font-size: 10.5px; }
  /* With the menu on the flap, the notes and key sit small under the QR code. */
  .back .extra { margin-top: 10px; }
  .back .extra p { font-size: 10px; line-height: 1.4; }
  .back .extra p::before, .back .extra p::after { width: 40px; margin: 8px auto; }
  .back .extra .tag-key { gap: 3px 9px; margin-top: 4px; font-size: 9px; }
  .back .extra .tag-key .key-note { font-size: 8.5px; }
  .flap.more { padding: 0; text-align: start; }
  .back .scan { display: flex; flex-direction: column; align-items: center; gap: 10px; margin: auto 0; }
  .back .scan svg { width: 1.7in; height: 1.7in; }
  .back .scan b { font-size: 14px; }
  .back .scan small { font-size: 8.5px; }
  .inside { display: block; }
  body { border: 0 !important; box-shadow: none !important; min-height: 0 !important; }
  .inside main { max-width: none; margin: 0 !important; border: 0 !important; outline: 0 !important; background: transparent !important; width: 100%; height: 100%; padding: 0.36in; font-size: var(--fs, 12px); }${frame}
  .inside main::before { display: none !important; }${awning}
  .inside .menu-content { height: 100%; column-count: 3; column-gap: 0.72in; column-fill: balance; display: block !important; }
  .inside .menu-section { padding-top: 0; margin: 0 0 1.3em; break-inside: avoid; display: block !important; }
  .inside h2 { font-size: 1.3em !important; margin: 0 0 .5em; padding-bottom: .35em; }
  .inside li { padding-top: .42em; padding-bottom: .42em; font-size: 1em; }
  .inside ul { grid-template-columns: 1fr !important; gap: .5em; }
  .inside .row { font-size: 1em; }
  .inside .desc { font-size: .88em !important; margin-top: .15em; line-height: 1.35; }
  .inside.split .menu-section { break-inside: auto; }
  .inside .menu-content.paned { display: flex !important; column-count: auto; gap: 0.72in; }
  .inside .pane { flex: 1 1 0; min-width: 0; height: 100%; display: flex; flex-direction: column; justify-content: center; }
  .inside .pane .menu-section:last-child { margin-bottom: 0; }
</style></head>`)}
<body>
  <div class="sheet outside">
    <div class="panel flap"><div class="extra">${note ? `<p>${note}</p>` : ""}${key}</div></div>
    <div class="panel back"><div class="scan">${qrSvg}<b>${qrSvg ? "Scan for our menu online" : "See our menu online"}</b><small>${link(qrUrl)}</small></div><span class="by">Menu by MENU-MADE</span></div>
    <div class="panel cover">${header}</div>
  </div>
  <div class="sheet inside"><main>${content}</main></div>
  <script>
    // A design with its own typefaces (skins.js) is measured once they have loaded; the rest at once, as before.
    (function (lay) {
      if (!document.fonts || !/@font-face/.test(document.head.innerHTML)) return lay();
      document.body.getBoundingClientRect(); document.fonts.ready.then(lay, lay);
    })(function () {
      var sheet = document.querySelector(".sheet.inside"), main = sheet.querySelector("main"), box = sheet.querySelector(".menu-content");
      var flap = document.querySelector(".flap"), back = document.querySelector(".back");
      var gap = 0.72 * 96, paneWidth = (box.clientWidth - 2 * gap) / 3;
      // n panels: the box is laid out n columns wide to measure (the sheet hides what runs past its edge meanwhile).
      function panels(n) { box.style.columnCount = n === 3 ? "" : String(n); box.style.width = n === 3 ? "" : (n * paneWidth + (n - 1) * gap) + "px"; }
      function fits(size) { main.style.setProperty("--fs", size + "px"); return box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1; }
      function largest() { for (var s = 19; s >= 7.5; s -= 0.5) if (fits(s)) return s; return 0; }
      // Whole sections per panel when that costs little; sections split between panels only for a long menu. "Little"
      // is up to 3px of type while the type stays 10px or more; below that, every half pixel counts and whole sections
      // win only when they cost no more than that.
      function best(n) {
        panels(n); sheet.classList.remove("split");
        var whole = largest();
        sheet.classList.add("split");
        var split = largest();
        return whole && split - whole <= (whole >= 10 ? 3 : 0.5) ? { n: n, size: whole, split: false } : { n: n, size: split, split: true };
      }
      var pick = best(3);
      if (pick.size < 9.5) { var four = best(4); if (four.size > pick.size) pick = four; }
      panels(pick.n); sheet.classList.toggle("split", pick.split);
      if (pick.size) fits(pick.size);
      // Nothing fits, even on four panels at the smallest type: the page says so, so a preview can leave the tri-fold
      // out instead of showing it cut off (rep-showcase.js). Card designs need more room than plain rows.
      else { fits(7.5); document.documentElement.setAttribute("data-tri-fold", "over"); }
      // Each panel's dishes sit in the middle of that panel (owner, Nov 12, 2026: "center everything in each section
      // of the trifold"): the browser's columns become panes, each holding what landed in its column.
      var count = pick.n, cols = []; for (var i = 0; i < count; i++) cols.push(i);
      var left = box.getBoundingClientRect().left, step = paneWidth + gap;
      function col(el) { return Math.max(0, Math.min(count - 1, Math.round((el.getBoundingClientRect().left - left) / step))); }
      var panes = cols.map(function () { var d = document.createElement("div"); d.className = "pane"; return d; });
      var plan = [];
      box.querySelectorAll(".menu-section").forEach(function (sec) {
        var h = sec.querySelector("h2"), list = sec.querySelector("ul"), parts = {};
        Array.prototype.forEach.call(list.children, function (li) { var c = col(li); (parts[c] = parts[c] || []).push(li); });
        var hc = h ? col(h) : -1;
        cols.forEach(function (c) {
          if (!parts[c] && hc !== c) return;
          plan.push({ c: c, sec: sec, list: list, h: hc === c ? h : null, items: parts[c] || [] });
        });
      });
      plan.forEach(function (p) {
        var sec = p.sec.cloneNode(false), list = p.list.cloneNode(false);
        if (!p.h) { sec.removeAttribute("id"); sec.removeAttribute("aria-labelledby"); }
        if (p.h) sec.appendChild(p.h);
        p.items.forEach(function (li) { list.appendChild(li); });
        if (p.items.length) sec.appendChild(list);
        panes[p.c].appendChild(sec);
      });
      box.textContent = "";
      panels(3);
      panes.slice(0, 3).forEach(function (d) { box.appendChild(d); });
      box.classList.add("paned");
      // The fourth panel is the flap: its dishes go there in the same type, numbered sections carry on counting, and
      // the notes and key the flap held move under the QR code.
      if (panes[3] && panes[3].firstChild) {
        var extra = flap.querySelector(".extra");
        if (extra && extra.firstChild) back.insertBefore(extra, back.querySelector(".by")); else if (extra) extra.remove();
        var more = document.createElement("main"), list = box.cloneNode(false);
        more.style.setProperty("--fs", pick.size + "px");
        list.removeAttribute("aria-label"); list.style.counterReset = "mm-section " + box.querySelectorAll("h2").length;
        list.appendChild(panes[3]); more.appendChild(list); flap.appendChild(more);
        flap.classList.add("inside", "more");
      }
      // Centred in its pane, a column can come out a few pixels taller than it measured: step the type down until
      // every pane holds its dishes.
      var mains = document.querySelectorAll(".inside main"), size = pick.size || 7.5;
      function spills() { return Array.prototype.some.call(document.querySelectorAll(".pane"), function (d) { return d.scrollHeight > d.clientHeight + 1; }); }
      for (var tries = 0; pick.size && tries < 4 && size > 7.5 && spills(); tries++) {
        size -= 0.5;
        Array.prototype.forEach.call(mains, function (m) { m.style.setProperty("--fs", size + "px"); });
      }
    });
  </script>
</body>
</html>`;
}

// Table tent: two faces, the top one upside down so it reads the right way once folded.
function tableTent({ head, header }, qrSvg, qrUrl) {
  if (!qrSvg) return null;
  // Their line under the name shows here too (owner, Dec 27, 2026); the plain "Menu" would only repeat "our menu".
  const plain = /<\/h1>\s*<p>\s*menu\s*<\/p>/i.test(header);
  const face = `<div class="face">${header}<div class="scan">${qrSvg}<div><span>Scan for</span><b>our menu</b><ol><li>Open your phone's camera</li><li>Point it at the code</li><li>Tap the link that appears</li></ol><small>${link(qrUrl)}</small></div></div><span class="by">Menu by MENU-MADE</span></div>`;
  return `<!doctype html>
<html lang="en">
${head.replace("</head>", `<style>${BASE}
  @page { size: letter; margin: 0; }
  body { width: 8.5in; height: 11in; overflow: hidden; }
  .face { height: 50%; display: flex; flex-direction: column; align-items: center; overflow: hidden; position: relative; }
  .face:first-child { transform: rotate(180deg); border-top: 1px dashed var(--rule); }
  .face header { width: 100%; padding: 22px 0.5in 14px !important; margin: 0 !important; border-radius: 0 !important; }
  .face header img { max-height: 0.9in; }
  .face h1 { font-size: 30px !important; }
  .face header p { ${plain ? "display: none;" : "margin-top: 6px !important;"} }
  /* The code and its instructions sit in a double-line box in the design's accent color, like the framed menu
     page (owner, Nov 12, 2026). */
  .scan { margin: auto; display: flex; align-items: center; justify-content: center; gap: 0.4in; text-align: left; padding: 0.28in 0.4in; border: 1px solid var(--accent); outline: 1px solid var(--accent); outline-offset: 5px; }
  .scan svg { width: 2.3in; height: 2.3in; flex: none; }
  .scan span { display: block; font-size: 22px; color: var(--ink); }
  .scan b { display: block; font-size: 42px; line-height: 1.05; font-family: inherit; }
  .scan ol { margin: 14px 0 12px; padding-left: 18px; font-size: 12px; line-height: 1.6; color: var(--muted); }
  .scan ol li { display: list-item; padding: 0; border: 0; border-radius: 0; background: none; text-align: left; }
  .scan small { font-size: 9px; }
  .by { position: absolute; bottom: 10px; left: 0; right: 0; text-align: center; }${plain ? "" : `
  /* Room for the line: a little off the logo, the header's edges and the code box, so it stays clear of the credit. */
  .face header { padding: 14px 0.5in 24px !important; }
  .face header img { max-height: 0.7in !important; }
  .scan { padding: 0.2in 0.36in; }
  .scan svg { width: 2.1in; height: 2.1in; }`}
</style></head>`)}
<body>
  ${face}
  ${face}
</body>
</html>`;
}

function buildPrintHtml(format, { pageHtml, qrSvg = "", qrUrl = "" } = {}) {
  const found = parts(stackSizePrices(pageHtml));   // size prices one under another, as on the page
  if (!found) return null;
  if (format === "print.pdf") return printPage(found, qrSvg, qrUrl);
  if (format === "tri-fold.pdf") return triFold(found, qrSvg, qrUrl);
  if (format === "table-tent.pdf") return tableTent(found, qrSvg, qrUrl);
  return null;
}

export { buildPrintHtml };
