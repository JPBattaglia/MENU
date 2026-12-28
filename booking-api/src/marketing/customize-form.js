// The Customize panel, shared by the menu, holiday and website generators and shown inside the MΞNU app
// (owner, Dec 27, 2026, from the "Customize window redesign" canvas):
//   - beside the design on a computer, over its lower part on a phone, so the design stays in view;
//   - every change shows on the real design at once: the form goes to the Customize address with ?draft=1, which draws
//     the page on screen and stores nothing (no AI). "Update all 12 designs" saves, as before;
//   - tabs: Look, Name, Items & prices (menu) or Look, Photos, Words, Contact (website); one line per menu item;
//   - colors from the logo, mistakes beside their field, a question before unsaved changes are dropped.
// Added as the page is served (like framed.js) and built from the plain form already in the page, so previews stored
// earlier get it too. Without the script that form still opens and posts, and the worker answers with a redirect.
// The panel lives in a shadow root: the designs' own CSS can't reach it, nor its CSS them.
// In the app: the app posts "mm-customize" to the page, which answers "mm-customize-open" and, when closed,
// { type: "mm-customize-done", saved }. Kept as text: the worker's bundler can add helper calls to real functions
// that the page doesn't have (so no backticks or dollar-brace in here).
const DRAFT_LOGO = "mm-draft-logo", DRAFT_PHOTO = "mm-draft-photo";
const draftLogo = (mime) => `data:${mime};${DRAFT_LOGO}`;
// A drawn page as the panel's picture of the design: no bar of its own, no edit buttons.
const draftPage = (html) => String(html).replace("</head>", () => `<style>.mm-preview, .mm-gen, .mm-spot-btn { display: none !important; } html body { padding-bottom: 0 !important; }</style>\n</head>`);

const PANEL_CSS = `
:host { all: initial; } * { box-sizing: border-box; }
[hidden] { display: none !important; }
.wrap { position: fixed; left: 0; right: 0; top: var(--top, 0px); height: calc(var(--vh, 100dvh) - var(--bar, 0px)); z-index: 2147483000; display: flex; font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #e8f6f7; text-align: left; -webkit-text-size-adjust: 100%; }
.stage { position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
.stage iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #fff; visibility: hidden; } .stage iframe.on { visibility: visible; }
.panel { width: 420px; flex: none; min-height: 0; display: flex; flex-direction: column; background: #071f2c; box-shadow: -8px 0 24px rgba(4,16,24,.28); }
.head { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 4px 20px; } h2 { margin: 0; font-size: 20px; line-height: 1.2; color: #fff; }
button { min-height: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: #fff; font: 700 15px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; touch-action: manipulation; }
.x { width: 44px; padding: 0; font-size: 28px; line-height: 1; } .line { box-shadow: inset 0 0 0 1px #6d8793; } .go { width: 100%; min-height: 48px; background: #007985; } 
.tabs { flex: none; display: flex; gap: 4px; margin: 0 20px; padding: 4px; border-radius: 10px; background: #0d2a38; } .tabs button { flex: 1 1 auto; padding: 0 8px; font-size: 14px; } .tabs [aria-selected=true] { background: #007985; }
form { flex: 1; min-height: 0; margin: 0; overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; padding: 18px 20px; scrollbar-width: thin; scrollbar-color: #7d949e transparent; }
.pane { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
label, .label { display: grid; gap: 6px; font-weight: 600; font-size: 15px; } small, .hint { font-weight: 400; font-size: 14px; color: #b4cbd2; } p { margin: 0; }
input:not([type=checkbox]):not([type=color]):not([type=file]), textarea, select { width: 100%; min-height: 44px; margin: 0; padding: 9px 12px; border: 1px solid #5d7884; border-radius: 8px; background: #0d2a38; color: #e8f6f7; font: 400 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; } textarea { resize: vertical; }
input[type=checkbox] { flex: none; width: 22px; height: 22px; margin: 0; accent-color: #00a7b5; } label.mm-own-check { display: flex; align-items: center; gap: 12px; min-height: 44px; font-weight: 400; }
.file { position: absolute; width: 1px; height: 1px; opacity: 0; } .drop { position: relative; display: grid; place-content: center; gap: 2px; min-height: 84px; padding: 10px; border: 2px dashed #00a7b5; border-radius: 10px; background: #0d2a38; text-align: center; cursor: pointer; color: #fff; font-weight: 700; } .drop:focus-within, .mini:focus-within { outline: 3px solid #9eeef3; outline-offset: 2px; }
.logo { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; } .logo img { width: 72px; height: 56px; padding: 4px; object-fit: contain; border-radius: 8px; background: repeating-conic-gradient(#8fa3ab 0 25%, #b9c7cc 0 50%) 0 0 / 14px 14px; } .logo span { flex: 1; min-width: 80px; font-weight: 600; font-size: 15px; }
.mini { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 8px; box-shadow: inset 0 0 0 1px #6d8793; font-weight: 700; cursor: pointer; }
.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .dot { width: 46px; min-height: 46px; padding: 0; border-radius: 50%; box-shadow: 0 0 0 1px #6d8793; } .dot[aria-pressed=true] { box-shadow: 0 0 0 3px #071f2c, 0 0 0 6px #fff; }
.pill { display: inline-flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 14px; border-radius: 23px; box-shadow: inset 0 0 0 1px #6d8793; font: 600 14px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; } .pill[aria-pressed=true], .pill.on { background: #007985; box-shadow: none; } .pill input { width: 28px; height: 28px; padding: 0; border: 0; background: none; cursor: pointer; }
.seg { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; } .seg button { padding: 0 2px; font-size: 14px; font-weight: 600; background: #1a3a49; } .seg [aria-pressed=true] { background: #007985; }
.thumbs { display: flex; flex-wrap: wrap; gap: 8px; } .thumbs img { width: 84px; height: 63px; object-fit: cover; border-radius: 8px; }
.sec { display: grid; } .sec > strong { font-size: 14px; color: #9eeef3; padding-bottom: 4px; } .it { border-top: 1px solid #29434f; padding: 6px 0; } .top { display: flex; align-items: center; gap: 8px; }
.top .name { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0; font-weight: 600; text-align: left; overflow-wrap: anywhere; } .name i { flex: none; width: 14px; font-style: normal; color: #9eeef3; } .top input { flex: none; width: 96px !important; text-align: right; }
.more { display: grid; gap: 12px; padding: 8px 0 12px 22px; } .chips { display: flex; flex-wrap: wrap; gap: 8px; } .chips button { font-size: 14px; font-weight: 600; border-radius: 22px; box-shadow: inset 0 0 0 1px #6d8793; } .chips [aria-pressed=true] { background: #007985; box-shadow: none; } .rm { justify-self: start; color: #ffb4b4; box-shadow: inset 0 0 0 1px #8a5a62; font-size: 14px; }
.err { padding: 10px 12px; border-radius: 8px; background: #5a1420; color: #fff; font-weight: 600; font-size: 15px; } [aria-invalid=true] { outline: 2px solid #ffb4a8; outline-offset: 2px; }
.foot { flex: none; display: grid; gap: 10px; padding: 12px 20px 16px; border-top: 1px solid #29434f; font-size: 14px; color: #b4cbd2; } .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .two .keep { background: #007985; }
button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible { outline: 3px solid #9eeef3; outline-offset: 2px; }
.note { position: absolute; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); padding: 14px 20px; border-radius: 12px; background: #071f2c; color: #fff; font-weight: 600; box-shadow: 0 8px 28px rgba(4,16,24,.45); outline: 0; }
.spin { display: inline-block; width: 16px; height: 16px; margin-right: 10px; vertical-align: -3px; border: 3px solid #ffffff55; border-top-color: #fff; border-radius: 50%; animation: s .9s linear infinite; } @keyframes s { to { transform: rotate(360deg); } } @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } }
@media (max-width: 900px) { .wrap { flex-direction: column; --bar: 0px !important; } .panel { width: 100%; height: 58%; border-radius: 18px 18px 0 0; margin-top: -16px; position: relative; box-shadow: 0 -10px 30px rgba(7,31,44,.35); } .panel.tall { height: 70%; } .foot { padding: 10px 20px calc(12px + env(safe-area-inset-bottom)); gap: 8px; } }
@media (max-width: 900px) and (max-height: 520px) { .panel, .panel.tall { height: 100%; margin: 0; border-radius: 0; } .stage { display: none; } }
@media print { .wrap { display: none; } }
`;

const PANEL_JS = String.raw`function customizePanel() {
  var old = document.getElementById("mm-own"), form = old && old.querySelector("form"); if (!form || !Element.prototype.attachShadow) return;
  var $ = function (n) { return form.querySelector('[name="' + n + '"]:not([type=hidden])'); };
  var action = form.getAttribute("action"), site = /website-preview/.test(action), limit = site ? 5 * 1024 * 1024 : 1.5 * 1024 * 1024;
  var framed = window.top !== window.self, bar = document.querySelector(site ? ".mm-gen" : ".mm-preview"), opener = bar && bar.querySelector(".mm-gen-own");
  var total = (/(\d+) designs/.exec(form.textContent) || [0, "12"])[1], title = (old.querySelector("h2") || {}).textContent || "Customize";
  var used = /^Using/.test(((form.querySelector(".mm-own-now") || {}).textContent || "").trim());
  function el(t, c, txt) { var n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = txt; return n; }
  function btn(c, txt, fn) { var b = el("button", c, txt); b.type = "button"; b.addEventListener("click", fn); return b; }
  function say(txt) { status.textContent = txt; }
  // Until it has been used the button says what it is for, where the bar has room ("Customize" stays first: the pages,
  // emails and videos all say to tap Customize).
  if (opener && !used && window.innerWidth > 600) opener.textContent = "Customize: add logo & colors";

  var host = null, status = el("div"), wrap, panel, stage, foot, save, tabs, panes = {}, inert = [];
  var dirty = false, saved = "", sending = false, seq = 0, timer = 0, asking = false, leaveTo = "", photos = [], items = null;
  status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  var IDLE = "Changes show on the " + (site ? "site" : "menu") + " as you make them.", CHANGED = "Shown on your design. Tap Update to save.";

  // ---- the form's own fields, sorted into tabs ----
  function field(n) { var i = $(n); return i ? i.closest("label") || i : null; }
  function fill(pane, names) { names.forEach(function (n) { var f = field(n); if (f) pane.appendChild(f); }); }
  function swapWords(node, from, to) { if (!node) return; for (var i = 0; i < node.childNodes.length; i++) { var c = node.childNodes[i]; if (c.nodeType === 3 && c.nodeValue.trim() === from) c.nodeValue = " " + to + " "; } }
  function sort() {
    var plan = site ? [["look", "Look"], ["photos", "Photos"], ["words", "Words"], ["contact", "Contact"]] : [["look", "Look"], ["name", "Name"], ["items", "Items & prices"]];
    var keep = [].slice.call(form.querySelectorAll("input[type=hidden]"));
    plan.forEach(function (p) { var d = el("div", "pane"); d.id = "pane-" + p[0]; d.setAttribute("role", "tabpanel"); d.setAttribute("aria-labelledby", "tab-" + p[0]); panes[p[0]] = d; });
    lookPane(panes.look);
    if (site) {
      if ($("photos")) photoPane(panes.photos);
      fill(panes.words, ["hide_name", "motto", "about"]);
      fill(panes.contact, ["phone", "email", "address", "hours", "order_url", "order_label", "instagram", "facebook", "tiktok", "yelp", "events", "events_url"]);
    } else {
      fill(panes.name, ["business_name", "hide_name", "subtitle"]);
      itemsPane(panes.items); fill(panes.items, ["allergens_checked"]);
    }
    keep.push(remove);
    while (form.firstChild) form.removeChild(form.firstChild);
    keep.forEach(function (h) { form.appendChild(h); });
    tabs = el("div", "tabs"); tabs.setAttribute("role", "tablist");
    plan.forEach(function (p) {
      form.appendChild(panes[p[0]]);
      var b = btn(null, p[1], function () { show(p[0]); }); b.id = "tab-" + p[0]; b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "pane-" + p[0]); tabs.appendChild(b);
    });
    tabs.addEventListener("keydown", function (e) {
      var list = [].slice.call(tabs.children), at = list.indexOf(e.target), to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : -9;
      if (at < 0 || to === -9) return; e.preventDefault(); to = list[(to + list.length) % list.length]; to.click(); to.focus();
    });
    show("look");
  }
  function show(name) {
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== name; });
    [].forEach.call(tabs.children, function (b) { var on = b.id === "tab-" + name; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    form.scrollTop = 0; if (panel) panel.classList.toggle("tall", name === "items" || name === "contact");
  }

  // ---- Look: logo, color, what sits behind the logo ----
  var logo = $("logo"), info = form.elements.logo_info, remove = el("input"), now = "", made = "", redraw = function () {};
  function currentLogo() { var i = document.querySelector('img[data-logo], img[src^="img/logo."]'); return i ? i.getAttribute("src") : ""; }
  function readFile(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsDataURL(file); }); }
  function lookPane(pane) {
    now = currentLogo(); remove.type = "hidden"; remove.name = "remove_logo";
    var drop = el("label", "drop"), row = el("div", "logo"), pic = el("img"), words = el("span"), again = el("label", "mini"), act = btn("line", "Remove", function () {
      if (logo.files && logo.files[0]) { logo.value = ""; made = ""; if (info) info.value = ""; } else remove.value = remove.value ? "" : "1";
      redraw(); changed();
    });
    pic.alt = ""; logo.className = "file";
    drop.appendChild(document.createTextNode("Add your logo")); drop.appendChild(el("small", null, "PNG, JPG or WebP, up to " + (site ? "5" : "1.5") + " MB"));
    again.appendChild(document.createTextNode("Replace"));
    [pic, words, again, act].forEach(function (n) { row.appendChild(n); }); pane.appendChild(drop); pane.appendChild(row);

    var brand = $("brand"), useIt = $("use_brand"), box = el("div", "label"), head = el("span"), dots = el("div", "row"), mine = el("label", "pill", "Pick my own"), plain = btn("pill", "Each design's own", function () { useIt.checked = false; paint(); changed(); });
    box.setAttribute("role", "group"); box.setAttribute("aria-label", "Color"); useIt.hidden = true; mine.appendChild(brand); box.appendChild(head); box.appendChild(dots); box.appendChild(useIt); pane.appendChild(box);
    var found = [];
    function paint() {
      while (dots.firstChild) dots.removeChild(dots.firstChild);
      head.textContent = found.length ? "Colors from your logo" : "Color"; var hit = false;
      found.forEach(function (hex) {
        var on = useIt.checked && brand.value.toLowerCase() === hex, b = btn("dot", "", function () { brand.value = hex; useIt.checked = true; paint(); changed(); });
        hit = hit || on; b.style.background = hex; b.setAttribute("aria-label", "Use " + hex); b.setAttribute("aria-pressed", String(on)); dots.appendChild(b);
      });
      mine.classList.toggle("on", useIt.checked && !hit); plain.setAttribute("aria-pressed", String(!useIt.checked)); dots.appendChild(mine); dots.appendChild(plain);
    }
    function pickedOwn() { useIt.checked = true; [].forEach.call(dots.querySelectorAll(".dot"), function (d) { d.setAttribute("aria-pressed", "false"); }); mine.classList.add("on"); plain.setAttribute("aria-pressed", "false"); }
    ["input", "change"].forEach(function (ev) { brand.addEventListener(ev, pickedOwn); });

    var bg = $("logo_bg"), behind = el("div", "label"), seg = el("div", "seg"); behind.setAttribute("role", "group"); behind.setAttribute("aria-label", "Behind the logo");
    if (bg) {
      behind.appendChild(el("span", null, "Behind the logo")); bg.hidden = true; behind.appendChild(bg); behind.appendChild(seg); pane.appendChild(behind);
      [["auto", "Auto"], ["none", "None"], ["light", "Light"], ["dark", "Dark"], ["accent", "Color"]].forEach(function (m) {
        var b = btn(null, m[1], function () { bg.value = m[0]; segs(); changed(); }); b.dataset.v = m[0]; seg.appendChild(b);
      });
    }
    function segs() { if (bg) [].forEach.call(seg.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === bg.value)); }); }
    segs();

    redraw = function () {
      var src = made || (remove.value ? "" : now), any = Boolean(made || now);
      drop.hidden = any; row.hidden = !any; behind.hidden = !src; (any ? again : drop).appendChild(logo);
      if (any) pic.src = made || now;
      pic.style.opacity = src ? "" : ".35"; words.textContent = src ? "Your logo" : "Logo removed";
      act.textContent = made ? "Undo" : remove.value ? "Undo" : "Remove"; act.setAttribute("aria-label", made ? "Undo the new logo" : remove.value ? "Put the logo back" : "Remove the logo");
      if (!src) { found = []; paint(); return; }
      logoColors(src).then(function (list) { found = list; paint(); });
    };
    logo.addEventListener("change", function () {
      var file = logo.files && logo.files[0]; if (!file) return; clear("logo");
      var bad = ["image/png", "image/jpeg", "image/webp"].indexOf(file.type) < 0 ? "The logo has to be a PNG, JPG or WebP image." : file.size > limit ? "That logo is over " + (site ? "5" : "1.5") + " MB. Try a smaller PNG or JPG." : "";
      if (bad) { logo.value = ""; made = ""; if (info) info.value = ""; redraw(); fail(bad, "logo"); return; }
      readFile(file).then(function (src) { made = src; remove.value = ""; redraw(); measured(20); });
    });
    // The page's own script measures the logo (logo_info); the picture waits a moment for it.
    function measured(n) { if (n && info && !info.value) setTimeout(function () { measured(n - 1); }, 60); else changed(); }
    paint(); redraw();
  }
  // Up to four strong, clearly different colors in the logo; none for a black and white one.
  function logoColors(src) {
    return new Promise(function (ok) {
      var im = new Image(); im.onerror = function () { ok([]); };
      im.onload = function () {
        try {
          var k = Math.min(1, 96 / Math.max(im.naturalWidth || 96, im.naturalHeight || 96)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round((im.naturalWidth || 96) * k)); c.height = Math.max(1, Math.round((im.naturalHeight || 96) * k));
          var g = c.getContext("2d"); g.drawImage(im, 0, 0, c.width, c.height); var d = g.getImageData(0, 0, c.width, c.height).data, bins = {}, seen = 0;
          for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 200) continue; seen++;
            var hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]); if (hi < 40 || hi - lo < 20) continue;
            var key = (d[i] >> 5) + "," + (d[i + 1] >> 5) + "," + (d[i + 2] >> 5), b = bins[key] || (bins[key] = [0, 0, 0, 0]); b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2];
          }
          var out = [];
          Object.keys(bins).map(function (x) { return bins[x]; }).sort(function (a, b) { return b[0] - a[0]; }).forEach(function (b) {
            if (out.length === 4 || b[0] < seen * 0.012) return; var rgb = [b[1] / b[0], b[2] / b[0], b[3] / b[0]];
            if (out.every(function (o) { return Math.abs(o[0] - rgb[0]) + Math.abs(o[1] - rgb[1]) + Math.abs(o[2] - rgb[2]) > 90; })) out.push(rgb);
          });
          ok(out.map(function (o) { return "#" + o.map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join(""); }));
        } catch (e) { ok([]); }
      };
      im.src = src;
    });
  }

  // ---- Photos (website): big phone photos are made smaller here before they go ----
  function photoPane(pane) {
    var input = $("photos"), max = Number((/up to (\d+)/.exec((field("photos") || {}).textContent || "") || [0, 6])[1]), drop = el("label", "drop"), list = el("div", "thumbs"), undo = btn("line", "Undo these photos", function () { photos = []; paint(); changed(); });
    input.className = "file"; input.removeAttribute("name");
    drop.appendChild(document.createTextNode("Add photos")); drop.appendChild(el("small", null, "Up to " + max + ". New ones go first.")); drop.appendChild(input);
    pane.appendChild(drop); pane.appendChild(list); pane.appendChild(undo); pane.appendChild(el("p", "hint", "To choose where each photo goes, close this and tap Change photo on any picture."));
    pane.dataset.for = "photos";
    function paint() { while (list.firstChild) list.removeChild(list.firstChild); photos.forEach(function (p) { var i = el("img"); i.src = p.src; i.alt = ""; list.appendChild(i); }); undo.hidden = !photos.length; }
    input.addEventListener("change", function () {
      var files = [].slice.call(input.files || []); input.value = ""; if (!files.length) return; clear();
      if (photos.length + files.length > max) { fail("Choose up to " + max + " photos.", "photos"); return; }
      if (files.some(function (f) { return ["image/png", "image/jpeg", "image/webp"].indexOf(f.type) < 0; })) { fail("Photos have to be PNG, JPG or WebP images.", "photos"); return; }
      Promise.all(files.map(shrink)).then(function (done) { photos = photos.concat(done); paint(); changed(); });
    });
    paint();
  }
  function shrink(file) {
    return new Promise(function (ok) {
      var im = new Image(), url = URL.createObjectURL(file); im.onerror = function () { ok({ file: file, src: url }); };
      im.onload = function () {
        var s = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)); if (s === 1 && file.size < 4500000) return ok({ file: file, src: url });
        var c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(function (b) { if (!b) return ok({ file: file, src: url }); URL.revokeObjectURL(url); ok({ file: new File([b], (file.name || "photo").split(".")[0] + ".jpg", { type: "image/jpeg" }), src: URL.createObjectURL(b) }); }, "image/jpeg", 0.85);
      };
      im.src = url;
    });
  }

  // ---- Items & prices (menu): one line per item; a tap opens its words and marks ----
  var MARKS = [["V", "Vegetarian"], ["VG", "Vegan"], ["GF", "Gluten-free"], ["DF", "Dairy-free"], ["HOT", "Spicy"], ["MI", "Contains milk"], ["EG", "Contains eggs"], ["FI", "Contains fish"], ["SH", "Contains shellfish"], ["TN", "Contains tree nuts"], ["PN", "Contains peanuts"], ["WH", "Contains wheat"], ["SO", "Contains soy"], ["SE", "Contains sesame"], ["N", "Contains nuts"]];
  function itemsPane(pane) {
    var src = document.getElementById("mm-items-data"), menu; try { menu = JSON.parse(src.textContent); } catch (e) { menu = { sections: [], notes: "" }; }
    var find = el("input"), list = el("div", "pane"), open = null; find.type = "search"; find.placeholder = "Find an item"; find.setAttribute("aria-label", "Find an item"); find.addEventListener("input", function (e) { e.stopPropagation(); draw(); });
    pane.dataset.for = "menu_json"; pane.appendChild(find); pane.appendChild(list);
    function touch() { items = menu; changed(); }
    function text(label, obj, key, max, area, after) {
      var l = el("label", null, label), i = el(area ? "textarea" : "input"); if (area) i.rows = 2; else i.type = "text"; i.maxLength = max; i.value = obj[key] || "";
      i.addEventListener("input", function () { obj[key] = i.value; if (after) after(i.value); touch(); }); l.appendChild(i); return l;
    }
    function draw(focus) {
      var q = find.value.trim().toLowerCase(); while (list.firstChild) list.removeChild(list.firstChild);
      menu.sections.forEach(function (s) {
        var hits = s.items.filter(function (it) { return !q || it === open || (it.name || "").toLowerCase().indexOf(q) >= 0; }); if (q && !hits.length) return;
        var sec = el("div", "sec");
        // The section's name is a line too: a tap opens it for renaming.
        sec.appendChild(line(s, s.name || "New section", null, function (more) { more.appendChild(text("Section name", s, "name", 120, false, function (v) { sec.querySelector(".name span").textContent = v || "New section"; })); }));
        sec.firstChild.querySelector(".name").style.color = "#9eeef3";
        hits.forEach(function (it) {
          sec.appendChild(line(it, it.name || "New item", it, function (more, name) {
            more.appendChild(text("Name", it, "name", 200, false, function (v) { name.textContent = v || "New item"; }));
            more.appendChild(text("Description", it, "description", 600, true));
            var chips = el("div", "chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Diet and allergen marks");
            MARKS.forEach(function (m) {
              var b = btn(null, m[1], function () {
                var on = (it.tags || []).indexOf(m[0]) >= 0, next = (it.tags || []).filter(function (c) { return c !== m[0]; }); if (!on) next.push(m[0]);
                it.tags = MARKS.map(function (x) { return x[0]; }).filter(function (c) { return next.indexOf(c) >= 0; }); b.setAttribute("aria-pressed", String(!on)); touch();
              }); b.setAttribute("aria-pressed", String((it.tags || []).indexOf(m[0]) >= 0)); chips.appendChild(b);
            });
            more.appendChild(chips); more.appendChild(btn("rm", "Remove item", function () { s.items.splice(s.items.indexOf(it), 1); open = null; draw(); touch(); }));
          }));
        });
        if (!q) sec.appendChild(btn("line", "Add an item", function () { open = { name: "", description: "", price: "" }; s.items.push(open); draw(true); }));
        list.appendChild(sec);
      });
      if (!q) list.appendChild(btn("line", "Add a section", function () { open = { name: "", description: "", price: "" }; menu.sections.push({ name: "", items: [open] }); draw(true); }));
      else if (!list.firstChild) list.appendChild(el("p", "hint", "No item with that name."));
      if (focus) { var f = list.querySelector(".more input"); if (f) { f.focus(); f.scrollIntoView({ block: "center" }); } }
    }
    function line(key, label, it, build) {
      var on = open === key, row = el("div", "it"), top = el("div", "top"), name = el("span", null, label), sign = el("i", null, on ? "\u2212" : "+"); sign.setAttribute("aria-hidden", "true");
      var b = btn("name", null, function () { var was = open === key; open = was ? null : key; var y = form.scrollTop; draw(); form.scrollTop = y; if (!was && it) lookAt(it.name); }); b.setAttribute("aria-expanded", String(on)); b.appendChild(sign); b.appendChild(name); top.appendChild(b);
      if (it) {
        var p = el("input"); p.type = "text"; p.maxLength = 80; p.value = it.price || ""; p.setAttribute("aria-label", "Price of " + (it.name || "new item")); p.addEventListener("focus", function () { lookAt(it.name); });
        p.addEventListener("input", function () { it.price = p.value; touch(); }); top.appendChild(p);
      }
      row.appendChild(top); if (on) { var more = el("div", "more"); build(more, name); row.appendChild(more); } return row;
    }
    draw();
  }
  // Scrolls the design to an item, so its change is in view.
  function lookAt(text) {
    var f = stage && stage.querySelector("iframe.on"), d = f && f.contentDocument, want = String(text || "").trim(); if (!d || !d.body || !want) return;
    var walk = d.createTreeWalker(d.body, 4), n; while ((n = walk.nextNode())) if (n.nodeValue.trim() === want && n.parentElement.getClientRects().length) { var r = n.parentElement.getBoundingClientRect(); f.contentWindow.scrollTo(0, f.contentWindow.scrollY + r.top - f.clientHeight * 0.35); return; }
  }

  // ---- mistakes ----
  function clear(name) {
    [].forEach.call(form.querySelectorAll(".err"), function (n) { if (!name || n.dataset.for === name) n.remove(); });
    [].forEach.call(form.querySelectorAll("[aria-invalid]"), function (i) { if (!name || i.name === name) { i.removeAttribute("aria-invalid"); i.removeAttribute("aria-describedby"); } });
  }
  function fail(text, name) {
    clear(); var err = el("p", "err", text); err.id = "mm-cz-err"; err.setAttribute("role", "alert"); err.dataset.for = name || "";
    var input = name && $(name), pane = input ? input.closest("[role=tabpanel]") : name && form.querySelector('[data-for="' + name + '"][role=tabpanel]');
    if (pane) show(pane.id.slice(5));
    if (input) {
      var at = input.type === "file" ? input.closest("label.drop, .logo") : input.closest("label") || input;
      at.parentNode.insertBefore(err, at.nextSibling); input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", err.id); if (input.type !== "file") input.focus({ preventScroll: true });
    } else { var here = pane || form.querySelector("[role=tabpanel]:not([hidden])"); here.insertBefore(err, here.firstChild); }
    err.scrollIntoView({ block: "center" });
  }

  // ---- the live view ----
  function values(draft) {
    if (items) form.elements.menu_json.value = JSON.stringify(items);
    var body = new FormData(form), fresh = logo && logo.files && logo.files[0];
    if (draft) { body.delete("logo"); if (fresh && made) body.set("logo_new", fresh.type); if (photos.length) body.set("photos_new", String(photos.length)); }
    else photos.forEach(function (p) { body.append("photos", p.file, p.file.name || "photo.jpg"); });
    return body;
  }
  function changed() {
    dirty = true; if (asking) ask(false); if (!sending) say(CHANGED);
    clearTimeout(timer); timer = setTimeout(live, 300);
  }
  function live() {
    var mine = ++seq, page = location.pathname.split("/").pop();
    fetch(action + "?draft=1" + (site ? "&page=" + encodeURIComponent(page) : ""), { method: "POST", body: values(true), headers: { Accept: "application/json" } })
      .then(function (r) { return r.json(); }).then(function (a) { if (mine === seq && host && a.ok && a.html) put(a.html, mine); })
      .catch(function () { if (mine === seq && host && dirty && !sending) say("Your changes are here, but the live view needs a connection."); });
  }
  // Drawn in a second frame behind the one on screen and swapped when ready, at the same place on the page: no flash.
  function put(html, mine) {
    var src = made || now; if (src && !remove.value) html = html.replace(/data:image\/[a-z]+;mm-draft-logo/g, function () { return src; }).replace(/img\/mm-draft-logo\.[a-z]+/g, function () { return src; });
    html = html.replace(/img\/mm-draft-photo-(\d)\.jpg/g, function (m, n) { return photos[n - 1] ? photos[n - 1].src : m; });
    var f = el("iframe"); f.title = "Your " + (site ? "site" : "menu") + " with your changes"; f.setAttribute("tabindex", "-1");
    var done = false, swap = function () {
      if (done) return; done = true; if (mine !== seq || !host) { f.remove(); return; }
      var last = stage.querySelector("iframe.on"), y = last ? last.contentWindow.scrollY : window.scrollY, w = f.contentWindow;
      w.document.documentElement.style.scrollBehavior = "auto"; w.scrollTo(0, y);
      // Links in the picture don't leave it; a menu's section links scroll.
      w.document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("a, button, input, form"); if (!a) return; var h = a.getAttribute("href") || ""; if (a.tagName === "A") { e.preventDefault(); var to = h.charAt(0) === "#" && h.length > 1 && w.document.getElementById(h.slice(1)); if (to) to.scrollIntoView(); } }, true);
      w.document.addEventListener("submit", function (e) { e.preventDefault(); }, true);
      f.classList.add("on"); if (last) last.remove();
    };
    f.addEventListener("load", swap); setTimeout(function () { if (f.isConnected && f.contentDocument && f.contentDocument.body) swap(); }, 2500);
    f.srcdoc = html; stage.appendChild(f);
  }

  // ---- open, update, close ----
  function size() {
    if (!host) return; var v = window.visualViewport; wrap.style.setProperty("--vh", (v ? v.height : window.innerHeight) + "px"); wrap.style.setProperty("--top", (v ? v.offsetTop : 0) + "px");
    wrap.style.setProperty("--bar", (framed || !bar || window.innerWidth <= 900 ? 0 : bar.offsetHeight) + "px");
  }
  function open() {
    if (host) return; host = el("div"); host.id = "mm-cz"; var root = host.attachShadow({ mode: "open" }), css = el("style"); css.textContent = window.__mmPanelCss;
    root.appendChild(css); root.appendChild(wrap); document.body.appendChild(host); document.documentElement.style.overflow = "hidden";
    [].forEach.call(document.body.children, function (n) { if (n === host || n.inert || /^(SCRIPT|STYLE)$/.test(n.tagName) || (n === bar && window.innerWidth > 900)) return; n.inert = true; inert.push(n); });
    size(); say(IDLE); live(); setTimeout(function () { tabs.querySelector("[aria-selected=true]").focus({ preventScroll: true }); }, 0);
    if (framed) window.parent.postMessage({ type: "mm-customize-open" }, "*");
  }
  function gone() {
    seq++; clearTimeout(timer); host.remove(); host = null; document.documentElement.style.overflow = ""; inert.forEach(function (n) { n.inert = false; }); inert = []; [].forEach.call(stage.querySelectorAll("iframe"), function (f) { f.remove(); });
  }
  // What was typed is dropped by opening the page again, which also shows what was saved.
  function leave() {
    var to = leaveTo || saved || (dirty ? location.href.split("#")[0] : ""), was = Boolean(saved), again = dirty || was; gone();
    if (framed) { window.parent.postMessage({ type: "mm-customize-done", saved: was, reload: again }, "*"); if (!again) return; return; }
    if (to) location.assign(to); else if (opener) opener.focus();
  }
  function ask(on) {
    asking = on; foot.querySelector(".two").hidden = !on; save.hidden = on; if (!on) leaveTo = "";
    if (on) { say("Close without saving your changes?"); foot.querySelector(".keep").focus(); } else say(dirty ? CHANGED : IDLE);
  }
  function close() { if (sending) return; if (dirty) ask(true); else leave(); }
  // Update closes the window at once (owner, Dec 27, 2026). Their design stays on screen with the changes and a short
  // note until every design is saved; then the saved design opens. If something is wrong the window comes back, with
  // everything typed and the reason beside its field.
  function update() {
    if (sending) return; clear(); sending = true; clearTimeout(timer);
    var body = values(false), note = el("div", "note"); note.setAttribute("role", "status"); note.tabIndex = -1;
    note.appendChild(el("span", "spin")); note.appendChild(document.createTextNode("Updating all " + total + " designs" + (site ? ". This can take up to a minute." : "")));
    live(); panel.hidden = true; wrap.appendChild(note); note.focus({ preventScroll: true });
    fetch(action, { method: "POST", body: body, headers: { Accept: "application/json" } })
      .then(function (r) { return r.json().catch(function () { return {}; }); }, function () { return { error: "We couldn't reach Menu-made. Check your connection and try again. Nothing you typed is lost." }; })
      .then(function (a) {
        sending = false; if (a.ok && a.url) { saved = a.url; dirty = false; leave(); return; }
        note.remove(); panel.hidden = false; dirty = true; say(CHANGED); fail(a.error || "That didn't update. Please try again.", a.field);
      });
  }

  // ---- put together ----
  sort(); form.noValidate = true; form.onsubmit = null; form.removeAttribute("onsubmit"); form.autocomplete = "off"; form.hidden = false;
  form.addEventListener("submit", function (e) { e.preventDefault(); update(); });
  form.addEventListener("input", function (e) { if (e.target.type === "file") return; if (e.target.name) clear(e.target.name); changed(); });
  form.addEventListener("change", function (e) { if (e.target.type === "checkbox" || e.target.tagName === "SELECT") changed(); });
  wrap = el("div", "wrap"); stage = el("div", "stage"); panel = el("div", "panel"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", title);
  var head = el("div", "head"); head.appendChild(el("h2", null, title)); var x = btn("x", "\u00d7", close); x.setAttribute("aria-label", "Close"); head.appendChild(x);
  foot = el("div", "foot"); save = btn("go", "Update all " + total + " designs", update); var two = el("div", "two"); two.hidden = true; two.appendChild(btn("line", "Discard", leave)); two.appendChild(btn("keep", "Keep editing", function () { ask(false); }));
  foot.appendChild(status); foot.appendChild(two); foot.appendChild(save);
  [head, tabs, form, foot].forEach(function (n) { panel.appendChild(n); }); wrap.appendChild(stage); wrap.appendChild(panel);
  wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); if (asking) ask(false); else close(); } });
  old.remove(); if (opener) { opener.onclick = null; opener.removeAttribute("onclick"); opener.addEventListener("click", function () { if (host) close(); else open(); }); }
  // The bar stays usable beside the panel; with unsaved changes its buttons ask first.
  if (bar) bar.addEventListener("click", function (e) { var a = e.target.closest("a[href]"); if (!host || !a || (!dirty && !sending)) return; e.preventDefault(); if (sending) return; ask(true); leaveTo = a.href; }, true);
  window.addEventListener("resize", size); if (window.visualViewport) { window.visualViewport.addEventListener("resize", size); window.visualViewport.addEventListener("scroll", size); }
  window.addEventListener("pageshow", function (e) { if (e.persisted && host) location.reload(); });
  if (framed) window.addEventListener("message", function (e) { if (e.source === window.parent && e.data && e.data.type === "mm-customize") open(); });
}`;

const SCRIPT = `<script>window.__mmPanelCss = ${JSON.stringify(PANEL_CSS)}; document.addEventListener("DOMContentLoaded", ${PANEL_JS});</script>`;
const customizeAware = (html) => String(html).includes('id="mm-own"') ? String(html).replace("</head>", () => `${SCRIPT}\n</head>`) : String(html);

export { DRAFT_LOGO, DRAFT_PHOTO, customizeAware, draftLogo, draftPage };
