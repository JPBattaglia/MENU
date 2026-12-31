// Hybrid app screens (owner decision Nov 8, 2026; design: the "Hybrid apps: Menu-made and Nino Battaglia" canvas).
// Real app screens drawn from live JSON (config.hybrid_url = booking-api/src/store-app/hybrid.js), so a change on the
// website shows here the next time the app opens, with no store build. The website opens in the in-app browser
// (@capacitor/browser) only where a screen would just copy it: checkout, the cart, the account, long pages.
// Two layouts: "services" (Menu-made: Home, Preview, Plans, Account) and "shop" (Nino: Shop, Work, Rewards, Cart).
// Started by app.js, which passes its small helpers. All text goes in with textContent; images come only from https
// addresses the worker checked.
(function () {
  "use strict";
  var SVG = "http://www.w3.org/2000/svg";
  var ICONS = {
    home: "M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    preview: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M14 3v6h6",
    plans: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M3 10h18",
    account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
    shop: "M6 2l-3 6v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8l-3-6z M3 8h18 M16 12a4 4 0 0 1-8 0",
    work: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M21 15l-5-5L5 21",
    rewards: "M12 2l3 7h7l-5.5 4.5 2 7.5-6.5-4.5L5.5 21l2-7.5L2 9h7z",
    cart: "M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6 M9 21h.01 M20 21h.01",
    back: "M15 18l-6-6 6-6",
    bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0",
    ideas: "M9 18h6 M10 22h4 M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2.3h6c0-1.1.4-1.8 1-2.3A7 7 0 0 0 12 2z",
    up: "M12 19V5 M5 12l7-7 7 7",
    expand: "M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5"
  };
  var STEP_PICS = ["upload", "design", "live"];
  // One of the moving step pictures (app.css .mm-anim; the website's index.html has the same pieces). Each entry is
  // [class, children]; a name ending in ".webp" is a picture.
  var STEP_PIECES = {
    upload: [["mm-an-paper", ["paper.webp", ["mm-an-read"]]], ["mm-an-frame", [[""], [""], [""], [""]]], ["mm-an-scan"], ["mm-an-chip mm-an-found", [[""], "9 dishes found"]]],
    design: [["mm-an-phone mm-an-p1", [["mm-an-scr", ["menu-pop.webp"]]]], ["mm-an-phone mm-an-p2", [["mm-an-scr", ["menu-coastal.webp"]]]], ["mm-an-phone mm-an-p3", [["mm-an-ring"], ["mm-an-scr", ["menu-taproom.webp"]]]], ["mm-an-tick", ["\u2713"]]],
    live: [["mm-an-tent", ["tent.webp"]], ["mm-an-beam"], ["mm-an-phone mm-an-p4", [["mm-an-scr", ["menu-taproom.webp", "menu-taproom-changed.webp"]]]], ["mm-an-chip mm-an-live", [[""], "Live"]], ["mm-an-chip mm-an-fix", [[""], "Turkey Club is now $16"]]]
  };
  function stepPic(name) {
    var wrap = document.createElement("div"), board = document.createElement("div");
    wrap.className = "mm-step-pic"; board.className = "mm-anim mm-anim-" + name; wrap.setAttribute("aria-hidden", "true"); wrap.appendChild(board);
    (function add(to, list) {
      list.forEach(function (x) {
        if (typeof x === "string" && /\.webp$/.test(x)) { var img = document.createElement("img"); img.src = "https://menu-made.com/assets/steps/parts/" + x; img.alt = ""; img.loading = "lazy"; to.appendChild(img); return; }
        if (typeof x === "string") { to.appendChild(document.createTextNode(x)); return; }
        var n = document.createElement(x[1] ? "span" : "i"); if (x[0]) n.className = x[0]; if (x[1]) add(n, x[1]); to.appendChild(n);
      });
    })(board, STEP_PIECES[name]);
    return wrap;
  }
  // Plays them while on screen, with a Pause button; still for people who ask for less motion.
  function playSteps(box, list) {
    if (!("IntersectionObserver" in window) || !list.querySelector(".mm-anim") || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var see = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle("is-seen", e.isIntersecting); }); }, { threshold: 0.25 });
    [].forEach.call(list.querySelectorAll(".mm-anim"), function (a) { see.observe(a); });
    list.classList.add("mm-playing");
    var b = document.createElement("button"); b.type = "button"; b.className = "mm-an-pause"; b.textContent = "Pause animation";
    b.addEventListener("click", function () { b.textContent = list.classList.toggle("mm-playing") ? "Pause animation" : "Play animation"; });
    box.appendChild(b);
  }
  var LABELS = { home: "Home", preview: "Preview", plans: "Pricing", account: "Account", shop: "Shop", work: "Work", rewards: "Rewards", cart: "Cart", ideas: "Ideas" };

  var t, cfg, data, root, screen, current = null, currentOpts = {}, interval = "month", chosenPlan = null, filter = "all", query = "";

  function icon(name, size) {
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("width", size || 22); s.setAttribute("height", size || 22); s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2");
    s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS(SVG, "path"); p.setAttribute("d", ICONS[name] || ""); s.appendChild(p);
    return s;
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function button(text, cls, onClick) { var b = el("button", cls || "hy-btn", text); b.type = "button"; if (onClick) b.addEventListener("click", onClick); return b; }
  function money(cents) { var d = (Number(cents) || 0) / 100; return "$" + d.toLocaleString("en-US", { minimumFractionDigits: d % 1 ? 2 : 0, maximumFractionDigits: 2 }); }

  // The in-app browser: the website without leaving the app. In a plain browser (store screenshots) a new tab.
  function openWeb(url) {
    if (!/^https:\/\//.test(String(url || ""))) return;
    // Nino's shop links carry this phone's member key, so what's bought counts toward the app rewards.
    if (data && data.app_param && /^https:\/\/ninobattaglia\.com\//.test(url)) url += (url.indexOf("?") < 0 ? "?" : "&") + data.app_param + "=" + encodeURIComponent(t.memberKey());
    var C = window.Capacitor;
    var plugin = C && C.isNativePlatform && C.isNativePlatform() ? ((C.Plugins && C.Plugins.Browser) || (C.registerPlugin ? C.registerPlugin("Browser") : null)) : null;
    if (plugin) { plugin.open({ url: url, toolbarColor: cfg.brand_color }).catch(function () { window.open(url, "_blank"); }); return; }
    window.open(url, "_blank", "noopener");
  }

  // ---- Nino's shop API (rewards card, ideas): each member's own data, straight from the shop ----
  function fans(path, body) {
    var init = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" };
    return fetch(data.fans_api + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j._ok = r.ok; return j; });
    });
  }

  // ---- notifications (the same native push the restaurant apps use: <api_base>/push/native) ----
  var push = { plugin: null, state: "off", listeners: [] };
  function pushChanged() { push.listeners.forEach(function (f) { try { f(); } catch (e) {} }); }
  function sendToken(tok) {
    var platform = window.Capacitor.getPlatform();
    var token = String(tok && tok.value || "");
    if (platform === "ios") token = token.toLowerCase();
    if (!(platform === "ios" ? /^[0-9a-f]{64,200}$/ : /^[A-Za-z0-9_:-]{100,4096}$/).test(token)) return;
    // "push-sent-v2" (Nov 17, 2026): every phone checks in once more, so real phones show as active and Google's
    // pre-launch test phones (which never open the app again) can be told apart and cleared.
    var sent = t.store.get("push-sent-v2") || {};
    push.state = "on"; pushChanged();
    if (sent.token === token && Date.now() - (sent.at || 0) < 7 * 86400000) return;
    t.api("push/native", { platform: platform, token: token, bundle_id: cfg.app_id, environment: cfg.push_environment || "production" })
      .then(function (r) { if (r.ok) t.store.set("push-sent-v2", { token: token, at: Date.now() }); }).catch(function () {});
  }
  function startPush() {
    push.plugin = t.pushPlugin();
    if (!push.plugin) return;
    push.plugin.addListener("registration", sendToken);
    push.plugin.addListener("registrationError", function () { push.state = "ask"; pushChanged(); });
    push.plugin.checkPermissions().then(function (p) {
      if (p.receive === "granted") { push.state = "on"; push.plugin.register(); }
      else push.state = p.receive === "denied" ? "denied" : "ask";
      pushChanged();
    }).catch(function () {});
  }
  function askPush(msg) {
    if (!push.plugin) return;
    push.plugin.requestPermissions().then(function (r) {
      if (r.receive === "granted") { push.state = "on"; push.plugin.register(); msg.textContent = "Notifications are on."; }
      else { push.state = "denied"; msg.textContent = "Notifications are off. You can turn them on later in Settings."; }
      pushChanged();
    }).catch(function () { msg.textContent = "Couldn't turn on notifications."; });
  }
  // A card that offers notifications while they're off (never shown in a plain browser).
  function pushCard(title, text) {
    var card = el("div", "hy-card hy-push");
    function draw() {
      while (card.firstChild) card.removeChild(card.firstChild);
      card.hidden = !push.plugin || push.state === "denied";
      var row = el("div", "hy-row"); row.appendChild(icon("bell", 22));
      var body = el("div"); body.appendChild(el("strong", null, title));
      body.appendChild(el("p", "hy-muted", push.state === "on" ? "Notifications are on." : text));
      row.appendChild(body); card.appendChild(row);
      if (push.state === "ask") { var msg = el("p", "hy-muted"); card.appendChild(button("Turn on notifications", "hy-btn", function () { askPush(msg); })); card.appendChild(msg); }
    }
    push.listeners.push(draw); draw();
    return card;
  }

  // ---- shell ----
  // The top bar: the brand (logo, as on the website) on every screen, then the screen's own title.
  function header(title, sub) {
    var h = el("header", "hy-head");
    var bar = el("div", "hy-brandbar");
    var logo = data.assets && data.assets.logo;
    if (data.theme === "nino") {
      if (logo) { var m = el("img", "hy-mark"); m.src = logo; m.alt = ""; bar.appendChild(m); }
      var word = el("span", "hy-word"); word.appendChild(el("strong", null, "NINO")); word.appendChild(el("small", null, "BATTAGLIA"));
      var wrap = el("span", "hy-wordwrap"); wrap.appendChild(word); bar.appendChild(wrap);
      // The tagline sits on the right of the bar (owner, Nov 9, 2026): the app has no menu button there.
      var tag = el("span", "hy-tagline hy-tagline-side"); tag.appendChild(el("span", null, "Graphic Design")); tag.appendChild(el("span", null, "& Branding"));
      bar.appendChild(tag);
    } else if (logo) {
      // The gear is the website's menu button; the app has no menu behind it, so it sits left of the MENU logo as part
      // of the brand (owner, Nov 10, 2026) and not on the right, where it looked like a button that did nothing.
      // The gear is the website's header gear with its brighter teeth (mirrors menu-made.com #487, Dec 25, 2026).
      if (data.assets.mark) {
        var g = el("img", "hy-gear"); g.src = data.theme === "menumade" ? "https://menu-made.com/MENU-gear-nav.png" : data.assets.mark;
        g.alt = ""; g.addEventListener("error", function () { if (g.src !== data.assets.mark) g.src = data.assets.mark; }); bar.appendChild(g);
      }
      var l = el("img", "hy-logo"); l.src = logo; l.alt = data.name; bar.appendChild(l);
    }
    else bar.appendChild(el("strong", "hy-word", data.name));
    h.appendChild(bar);
    // Menu-made (owner, Nov 10, 2026): the gear and MENU logo stay exactly as on Home on every page, with the page's
    // title on the right of the same bar; the line under it is its own section below the header.
    if (title && data.theme === "menumade") {
      bar.appendChild(el("h1", "hy-side-title" + (String(title).length > 12 ? " is-long" : ""), title));
      if (!sub) return h;
      var both = document.createDocumentFragment(); both.appendChild(h); both.appendChild(el("p", "hy-subline", sub));
      return both;
    }
    if (title) {
      var box = el("div", "hy-titlebox"); box.appendChild(el("h1", null, title)); if (sub) box.appendChild(el("p", null, sub));
      h.appendChild(box);
    }
    return h;
  }
  function applyTheme() {
    if (!data.theme || document.body.classList.contains("hy-theme-" + data.theme)) return;
    document.body.classList.add("hy-theme-" + data.theme);
    var fonts = { nino: "family=Barlow+Condensed:wght@600;700;800&family=DM+Sans:wght@400;500;600;700", menumade: "family=Aldrich&family=Philosopher:wght@400;700" }[data.theme];
    if (fonts) { var link = el("link"); link.rel = "stylesheet"; link.href = "https://fonts.googleapis.com/css2?" + fonts + "&display=swap"; document.head.appendChild(link); }
    var a = data.assets || {};
    var root = document.documentElement.style;
    if (/^https:\/\//.test(a.backdrop || "")) root.setProperty("--hy-backdrop", "url(\"" + a.backdrop + "\")");
    if (/^https:\/\//.test(a.grain || "")) root.setProperty("--hy-grain", "url(\"" + a.grain + "\")");
  }
  function show(tab, opts) {
    if (!opts || !opts.keep) window.scrollTo(0, 0);
    current = tab; currentOpts = opts || {};
    Array.prototype.forEach.call(root.querySelectorAll(".hy-tabs button"), function (b) {
      if (b.getAttribute("data-tab") === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    push.listeners = [];
    // A seasonal generator's screens wear the website's holiday look (app.css body.hy-xmas); every other screen doesn't.
    document.body.classList.remove("hy-studio"); document.body.classList.remove("hy-xmas");
    var oldSky = document.querySelector("body > .hy-fireworks"); if (oldSky) oldSky.parentNode.removeChild(oldSky);
    while (screen.firstChild) screen.removeChild(screen.firstChild);
    var draw = (data.kind === "shop" ? SHOP : SERVICES)[tab];
    if (draw) draw(screen, opts || {});
  }
  function build() {
    applyTheme();
    while (root.firstChild) root.removeChild(root.firstChild);
    screen = el("div", "hy-screen"); screen.id = "hy-screen"; screen.setAttribute("role", "main");
    var nav = el("nav", "hy-tabs"); nav.setAttribute("aria-label", "Sections");
    nav.style.gridTemplateColumns = "repeat(" + data.tabs.length + ", minmax(0, 1fr))";
    data.tabs.forEach(function (tab) {
      var b = el("button"); b.type = "button"; b.id = "hy-t-" + tab; b.setAttribute("data-tab", tab);
      b.appendChild(icon(tab)); b.appendChild(el("span", null, LABELS[tab] || tab));
      b.addEventListener("click", function () { show(tab); });
      nav.appendChild(b);
    });
    root.appendChild(screen); root.appendChild(nav);
    if (data.kind === "shop") cartBadge();
  }

  // ---- Menu-made (services) ----
  // ---- Menu-made: the generators run inside the app (owner, Nov 10, 2026: "too much redirects to the website and
  // needs to be rebuilt with as much native as possible"). The form, the wait, the designs (in a frame on this
  // screen) and the three buttons are the app's own; only checkout opens the website. ----
  var gen = { kind: null, step: "choose", state: null, index: 0, error: "" }, account = null;
  // Any generator in season first, then the two regular ones (data.seasonal: the Holiday menu generator, Nov 11, 2026). App
  // builds from before that never read data.seasonal, so they keep showing the two they have words for.
  // Store listing pictures (scripts/store-screenshots.mjs sets MM_STORE_SHOTS) show the app as it is all year: nothing
  // seasonal, and no pop-up over the screens being photographed (build 86 failed on it, Nov 11, 2026).
  // New Year's look from Dec 25, Pacific (owner, Dec 21, 2026), as holiday-theme.js does on the website: app.css html.hy-nye,
  // and no Christmas wording, choice or designs once Christmas is over.
  function newYear() {
    var today = "";
    try { today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()); } catch (e) {}
    return today >= "2026-12-25" && today < "2027-11-01";
  }
  // Random fireworks instead of falling snow (owner, Dec 21, 2026): each goes up at its own spot, time, size and color.
  function fireworks(host, cls) {
    var cv = document.createElement('canvas'), g = cv.getContext && cv.getContext('2d');
    if (!g) return;
    cv.className = cls; cv.setAttribute('aria-hidden', 'true');
    host.insertBefore(cv, host.firstChild);
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var hues = [['#ffe9a8', '#f0c75e'], ['#ffffff', '#cfd8ff'], ['#ffd0e6', '#ff6fae'], ['#c9f4ff', '#4fd6f0'], ['#e2d2ff', '#a07bff'], ['#ffd9b0', '#ff9d4a']];
    var w = 0, h = 0, rockets = [], sparks = [], next = 200, last = 0;
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function size() {
      var d = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
    }
    function burst(x, y) {
      var c = hues[Math.floor(Math.random() * hues.length)], n = Math.round(rnd(60, 110)), v = rnd(0.17, 0.36) * (w < 600 ? 0.7 : 1), ring = Math.random() < 0.25, life = rnd(1500, 2400);
      for (var i = 0; i < n; i++) {
        var a = i / n * 6.283 + rnd(-0.05, 0.05), s = v * (ring ? rnd(0.93, 1) : Math.sqrt(rnd(0.08, 1)));
        sparks.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, mark: 0, trail: [[x, y]], life: life * rnd(0.7, 1), c: c[Math.random() < 0.45 ? 0 : 1], r: rnd(1.3, 2.6) });
      }
    }
    function step(ms) {
      next -= ms;
      if (next <= 0 && rockets.length < 3) { rockets.push({ x: rnd(0.06, 0.94) * w, y: h + 5, top: rnd(0.12, 0.6) * h, v: rnd(0.5, 0.75) * h / 1000 }); next = rnd(350, 1300); }
      rockets = rockets.filter(function (r) { r.y -= r.v * ms; if (r.y > r.top) return true; burst(r.x, r.top); return false; });
      var drag = Math.pow(0.9985, ms);
      sparks = sparks.filter(function (p) { p.t += ms; p.vx *= drag; p.vy = p.vy * drag + 0.00005 * ms; p.x += p.vx * ms; p.y += p.vy * ms; if (p.t - p.mark >= 32) { p.mark = p.t; p.trail.push([p.x, p.y]); if (p.trail.length > 9) p.trail.shift(); } return p.t < p.life; });
    }
    function draw() {
      // Wiped every frame, so nothing is left behind; each spark's trail is drawn from the places it has just been.
      g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      rockets.forEach(function (r) {
        g.strokeStyle = '#ffe9a8'; g.lineWidth = 1.6;
        for (var i = 0; i < 4; i++) { g.globalAlpha = 0.7 - i * 0.17; g.beginPath(); g.moveTo(r.x, r.y + i * 14); g.lineTo(r.x, r.y + i * 14 + 14); g.stroke(); }
      });
      sparks.forEach(function (p) {
        var k = Math.min(1, (1 - p.t / p.life) * 1.5) * 0.9, q = p.trail, n = q.length;
        g.strokeStyle = p.c; g.lineWidth = p.r;
        for (var i = n - 1; i > 0; i--) { g.globalAlpha = k * i / n; g.beginPath(); g.moveTo(q[i][0], q[i][1]); g.lineTo(q[i - 1][0], q[i - 1][1]); g.stroke(); }
      });
      g.globalAlpha = 1;
    }
    function frame(now) {
      if (!cv.isConnected) { window.removeEventListener('resize', size); return; }
      step(Math.min(now - (last || now), 50)); last = now; draw(); requestAnimationFrame(frame);
    }
    size(); window.addEventListener('resize', size);
    // Reduced motion asked: a few bursts drawn once, holding still.
    if (still) { for (var i = 0; i < 4; i++) burst(rnd(0.1, 0.9) * w, rnd(0.1, 0.6) * h); next = 1e9; for (var j = 0; j < 30; j++) step(20); draw(); window.removeEventListener('resize', size); return; }
    requestAnimationFrame(frame);
  }
  function seasonal() {
    var list = !window.MM_STORE_SHOTS && Array.isArray(data.seasonal) ? data.seasonal : [];
    var on = newYear(); document.documentElement.classList.toggle("hy-nye", on);
    if (on) list.forEach(function (g) {
      if (g.key !== "holiday" || g.newYearDone) return;
      g.newYearDone = true;
      function say(o, k) {
        if (o && typeof o[k] === "string") o[k] = o[k].replace(/Christmas (?:and|or) New Year['\u2019]s Eve menus?/g, "New Year's Eve menu")
          .replace(/per holiday, or \$\d+ for Christmas and New Year['\u2019]s Eve\. Or/, "or").replace(/ per holiday/g, "");
      }
      ["badge", "text", "card_text"].forEach(function (k) { say(g, k); });
      say(g.strip, "text");
      if (Array.isArray(g.occasions)) g.occasions = g.occasions.filter(function (o) { return o.key !== "christmas"; });
      if (g.designs && Array.isArray(g.designs.groups)) {
        g.designs.groups = g.designs.groups.filter(function (x) { return x.title !== "Christmas"; });
        g.designs.groups.forEach(function (x) { if (x.title === "Either holiday") x.title = "Also good for New Year's Eve";
          (x.items || []).forEach(function (it) { ["image", "large"].forEach(function (k) { if (it[k]) it[k] = String(it[k]).replace(/(winterlights|candlelight|silvergold)(-large)?\.webp/, "$1-ny$2.webp"); }); }); });
        g.designs.title = "Six New Year's Eve designs";
        g.designs.text = "Your menu is shown in all six, so you can pick the one you like. Tap a design to see it full size.";
      }
    });
    return list;
  }
  function inSeason(g) { return seasonal().indexOf(g) >= 0; }
  function allGens() { return seasonal().concat(data.generators || []); }
  function genSpec(kind) { return allGens().filter(function (g) { return g.key === kind; })[0] || null; }
  function noun(g) { return g.noun || (g.key === "menu" ? "menu" : "website"); }
  function saved(kind) {
    var all = t.store.get("previews") || {}; var p = all[kind];
    return p && /^[a-f0-9]{36}$/.test(p.token || "") && Date.now() - (p.at || 0) < 72 * 3600000 ? p : null;
  }
  function remember(kind, token, business) { var all = t.store.get("previews") || {}; if (token) all[kind] = { token: token, at: Date.now(), business: business || "" }; else delete all[kind]; t.store.set("previews", all); }
  // Full site (mirrors the site's site-preview.js, MENU #415, Dec 8, 2026): one short request per step (plan, then a
  // few pages at a time) until every page of their current website is built; then the designs, with what it costs.
  function fullSite(g, token, business, website) {
    function studioWith(note) { gen = { kind: g.key, step: "studio", state: null, index: 0, error: "", token: token, note: note }; if (current === "preview") show("preview"); }
    if (!website) { studioWith("Your 4-page site is ready. For the full site, add your current website under \"Already have a website?\" next time."); return; }
    var url = g.create_url.replace(/\/create$/, "/fullsite/") + token, step = null, tries = 0;
    function progress(line) { gen = { kind: g.key, step: "busy", business: business, line: line, error: "" }; if (current === "preview") show("preview"); }
    function next() {
      progress(step ? "Building the full site: " + (step.done + step.failed.length) + " of " + step.total + " pages read…" : "Building the full site: reading your website's menu…");
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ website: website }) }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (a) { return { r: r, a: a }; });
      }, function () { return { r: null, a: null }; }).then(function (out) {
        var a = out.a;
        if (!a || !a.ok) {
          if (++tries < 3 && (!out.r || out.r.status >= 500)) { setTimeout(next, 3000); return; }
          studioWith(((a && a.error) || "The full site stopped partway.") + " Here is the 4-page version."); return;
        }
        tries = 0; step = a;
        if (a.stage !== "finished") { next(); return; }
        var n = a.done, missed = a.failed.length ? " " + a.failed.length + " page" + (a.failed.length === 1 ? "" : "s") + " couldn't be read: " + a.failed.join(", ") + "." : "";
        studioWith("Full site ready: " + n + " of your pages plus Home, About and Contact." + missed + " When you choose your design: $299 plus $50 for each of the " + n + " extra page" + (n === 1 ? "" : "s") + ", $" + (299 + 50 * n) + " in all.");
      });
    }
    next();
  }
  // The wait while a menu is read or designs are rebuilt: the app's gear, turning, with what is happening now.
  function busyScreen(lines, wait) {
    var box = el("div", "hy-busy"); box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite");
    var pic = loaderPicture("hy-busy-img"); if (pic) box.appendChild(pic); else box.appendChild(el("span", "hy-busy-ring"));
    var line = el("strong", "hy-busy-line", lines[0] || "Working…"); box.appendChild(line);
    if (wait) box.appendChild(el("p", "hy-muted", wait));
    var i = 0; var timer = setInterval(function () {
      if (!document.body.contains(box)) { clearInterval(timer); return; }
      if (i < lines.length - 1) { i++; line.textContent = lines[i]; }
    }, 9000);
    return box;
  }
  function openGenerator(kind) {
    var p = saved(kind);
    gen = { kind: kind, step: p ? "studio" : "form", state: null, index: 0, error: "", token: p ? p.token : null };
    show("preview");
  }
  // The same measurement the website's Customize makes of a chosen logo, so each design can make it stand out.
  function measureLogo(file) {
    if (!file || !window.createImageBitmap) return Promise.resolve("");
    return createImageBitmap(file).then(function (bmp) {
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
      return "t=" + (clear / (w * h) > 0.05 ? 1 : 0) + ";l=" + (ink ? (sum / ink).toFixed(3) : "0.5") + ";c=" + (box > 0 ? (ink / box).toFixed(2) : "1") + ";b=" + (edge && edgeSolid / edge > 0.9 ? 1 : 0);
    }).catch(function () { return ""; });
  }

  // The generator's how-to video (owner, Nov 15, 2026: the site's instruction videos belong in the app too). The same
  // file as menu-made.com, from the feed's g.video. One Full screen button that always works, as try-video.js does on
  // the site: the iPhone player first (webkitEnterFullscreen), then the browser's full screen, then the video filling
  // the whole screen with a Close button (Android's web view often refuses real full screen).
  function howToVideo(g) {
    var v = g && g.video;
    if (!v || !/^https:\/\//.test(v.src || "")) return null;
    var fig = el("figure", "hy-howto");
    var frame = el("div", "hy-howto-frame");
    var video = el("video"); video.controls = true; video.preload = "none"; video.setAttribute("playsinline", "");
    video.setAttribute("controlslist", "nofullscreen"); video.setAttribute("aria-label", v.label || "How it works");
    if (/^https:\/\//.test(v.poster || "")) video.poster = v.poster;
    var src = el("source"); src.src = v.src; src.type = "video/mp4"; video.appendChild(src);
    frame.appendChild(video);
    var full = button("Full screen", "hy-howto-full");
    full.insertBefore(icon("expand", 18), full.firstChild);
    full.setAttribute("aria-label", "Watch full screen");
    var close = button("Close", "hy-howto-close"); close.hidden = true;
    function fill(on) {
      frame.classList.toggle("is-filling", on); close.hidden = !on;
      document.body.classList.toggle("hy-sheet-open", on);
      if (!on) { try { video.pause(); } catch (e) {} }
    }
    full.addEventListener("click", function () {
      try { if (video.paused) video.play().catch(function () {}); } catch (e) {}
      if (video.webkitEnterFullscreen && /iP(hone|ad|od)/.test(navigator.userAgent)) { try { video.webkitEnterFullscreen(); return; } catch (e) {} }
      // Mirrors menu-made.com #303 (owner, Nov 17, 2026): some web views never answer the full-screen request (neither
      // yes nor no), so the button did nothing. If the video isn't full screen after a moment it fills the screen
      // instead; a late "yes" still wins (the fill is undone when full screen starts).
      var settled = false;
      var fallback = function () {
        if (settled || isFull()) return;
        settled = true; fill(true);
      };
      var ask;
      try { ask = frame.requestFullscreen ? frame.requestFullscreen() : frame.webkitRequestFullscreen ? Promise.resolve(frame.webkitRequestFullscreen()) : Promise.reject(); } catch (e) { ask = Promise.reject(e); }
      Promise.resolve(ask).then(function () { setTimeout(fallback, 300); }).catch(fallback);
      setTimeout(fallback, 700);
    });
    function isFull() { return Boolean(document.fullscreenElement || document.webkitFullscreenElement); }
    function lateYes() { if (isFull() && frame.classList.contains("is-filling")) { frame.classList.remove("is-filling"); close.hidden = true; document.body.classList.remove("hy-sheet-open"); } }
    frame.addEventListener("fullscreenchange", lateYes);
    frame.addEventListener("webkitfullscreenchange", lateYes);
    close.addEventListener("click", function () { fill(false); });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && frame.classList.contains("is-filling")) fill(false); });
    frame.appendChild(close);
    fig.appendChild(frame);
    var cap = el("figcaption"); cap.appendChild(el("span", null, v.caption || "Watch how it works.")); cap.appendChild(full);
    fig.appendChild(cap);
    return fig;
  }

  // Preview tab, first page: pick a generator. Each card says what its three buttons do, so the screen that follows
  // makes sense the first time.
  function chooser(s) {
    s.appendChild(header("Free preview", "See it before you checkout"));
    allGens().forEach(function (g) {
      var card = el("div", "hy-card hy-gen" + (inSeason(g) ? " hy-gen-holiday" : ""));
      var top = el("div", "hy-plan-top"); top.appendChild(el("h2", null, g.title)); top.appendChild(el("span", "hy-pill", g.count + " designs")); card.appendChild(top);
      card.appendChild(el("p", null, g.text));
      var vid = howToVideo(g); if (vid) card.appendChild(vid);
      card.appendChild(el("h3", "hy-label hy-label-in", "The three buttons you'll see"));
      var list = el("ul", "hy-keys");
      (g.buttons || []).forEach(function (b) { var li = el("li"); li.appendChild(el("span", "hy-key", b.label)); li.appendChild(el("span", "hy-muted", b.text)); list.appendChild(li); });
      card.appendChild(list);
      var have = saved(g.key);
      card.appendChild(button(have ? "Open my " + noun(g) + " preview" : "Start the " + g.title.toLowerCase(), "hy-btn hy-btn-big", function () { openGenerator(g.key); }));
      if (have) card.appendChild(button("Start again with another menu", "hy-link", function () { remember(g.key, null); openGenerator(g.key); }));
      s.appendChild(card);
    });
  }

  // A generator's designs to look through before uploading (the Holiday menu generator: the six holiday designs, as
  // the website's Holiday Menu page shows them above its form). Tap one to see it full size, scroll down the whole
  // menu, and step through them all with the arrows or a swipe, as holiday-designs.js does on the site.
  function designGallery(d, toForm) {
    var card = el("div", "hy-card hy-designs");
    card.appendChild(el("h2", null, d.title || "The designs"));
    if (d.text) card.appendChild(el("p", null, d.text));
    var all = [];
    (Array.isArray(d.groups) ? d.groups : []).forEach(function (group) {
      var items = (Array.isArray(group.items) ? group.items : []).filter(function (x) { return x && x.name && /^https:\/\//.test(x.image || "") && /^https:\/\//.test(x.large || ""); });
      if (!items.length) return;
      if (group.title) card.appendChild(el("h3", null, group.title));
      var grid = el("div", "hy-design-grid");
      items.forEach(function (x) {
        var at = all.length; all.push(x);
        var fig = el("figure");
        var zoom = el("button", "hy-design-zoom"); zoom.type = "button"; zoom.setAttribute("aria-label", "See the " + x.name + " design full size");
        var img = el("img"); img.src = x.image; img.alt = x.alt || x.name + " design"; img.width = 420; img.height = 700; img.loading = "lazy"; zoom.appendChild(img);
        zoom.addEventListener("click", function () { open(at); });
        var cap = el("figcaption", null, x.name); if (x.note) cap.appendChild(el("span", null, x.note));
        fig.appendChild(zoom); fig.appendChild(cap); grid.appendChild(fig);
      });
      card.appendChild(grid);
    });
    function open(at) {
      var last = document.activeElement, index = at;
      var box = el("div", "hy-lightbox"), panel = el("div", "hy-lightbox-panel");
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
      var head = el("div", "hy-lightbox-head"), words = el("div"), title = el("h2"), note = el("p");
      words.appendChild(title); words.appendChild(note); head.appendChild(words);
      var x = button("\u00d7", "hy-lightbox-close", close); x.setAttribute("aria-label", "Close"); head.appendChild(x);
      var scroll = el("div", "hy-lightbox-scroll"), pic = el("img"); scroll.appendChild(pic);
      var foot = el("div", "hy-lightbox-foot");
      function nav(step, label, text) {
        var b = el("button", "hy-lightbox-nav"); b.type = "button"; b.setAttribute("aria-label", label);
        if (step < 0) { b.appendChild(document.createTextNode("\u2039")); b.appendChild(el("span", null, " " + text)); }
        else { b.appendChild(el("span", null, text + " ")); b.appendChild(document.createTextNode("\u203a")); }
        b.addEventListener("click", function () { show(index + step); }); return b;
      }
      foot.appendChild(nav(-1, "Previous design", "Previous"));
      foot.appendChild(button(d.action || "See my menu in it free", "hy-btn", function () { close(); if (toForm) toForm(); }));
      foot.appendChild(nav(1, "Next design", "Next"));
      panel.appendChild(head); panel.appendChild(scroll); panel.appendChild(foot); box.appendChild(panel);
      function show(i) {
        index = (i + all.length) % all.length; var it = all[index];
        pic.src = it.large; pic.alt = it.alt || it.name + " design"; title.textContent = it.name; note.textContent = it.note || "";
        panel.setAttribute("aria-label", it.name + " design"); scroll.scrollTop = 0;
      }
      function close() { if (box.parentNode) box.parentNode.removeChild(box); document.body.classList.remove("hy-sheet-open"); if (last && last.focus) last.focus(); }
      box.addEventListener("click", function (ev) { if (ev.target === box) close(); });
      var x0 = null;
      pic.addEventListener("touchstart", function (ev) { x0 = ev.touches[0].clientX; }, { passive: true });
      pic.addEventListener("touchend", function (ev) { if (x0 === null) return; var dx = ev.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) show(index + (dx < 0 ? 1 : -1)); });
      show(at); document.body.appendChild(box); document.body.classList.add("hy-sheet-open");
      try { x.focus(); } catch (e) {}
    }
    return all.length ? card : null;
  }

  // Common slips after the @, the same list as the site's document-upload.js (MENU #297): returns the likely intended
  // address, or null when nothing looks mistyped.
  var DOMAIN_FIX = { gmial: "gmail", gmal: "gmail", gamil: "gmail", gmai: "gmail", gnail: "gmail", gmaill: "gmail", gmail1: "gmail",
    yaho: "yahoo", yahooo: "yahoo", yhoo: "yahoo", hotmial: "hotmail", hotmal: "hotmail", hotmai: "hotmail", homail: "hotmail",
    iclod: "icloud", icoud: "icloud", iclould: "icloud", outlok: "outlook", outloo: "outlook", outlool: "outlook" };
  var TLD_FIX = { con: "com", ocm: "com", cmo: "com", comm: "com", coom: "com", vom: "com", xom: "com", cpm: "com",
    nte: "net", nett: "net", ogr: "org", rog: "org", edi: "edu" };
  function emailTypo(address) {
    var m = /^([^\s@]+)@([^\s@]+)\.([a-z]+)$/i.exec(String(address || "").trim());
    if (!m) return null;
    var name = m[2].toLowerCase(), tld = m[3].toLowerCase();
    var fixedName = DOMAIN_FIX.hasOwnProperty(name) ? DOMAIN_FIX[name] : name, fixedTld = TLD_FIX.hasOwnProperty(tld) ? TLD_FIX[tld] : tld;
    return fixedName === name && fixedTld === tld ? null : m[1] + "@" + fixedName + "." + fixedTld;
  }

  // The generator's form: business, email and the menu file; then the wait; then the designs.
  function genForm(s, g) {
    var bar = el("div", "hy-bar");
    var back = el("button", "hy-icon-btn"); back.type = "button"; back.setAttribute("aria-label", "Back to the generators"); back.appendChild(icon("back"));
    back.addEventListener("click", function () { gen = { kind: null, step: "choose" }; show("preview"); });
    bar.appendChild(back); bar.appendChild(el("strong", null, g.title)); s.appendChild(bar);
    var me = t.store.get("me") || {};
    var form = el("form", "hy-card hy-form"); form.noValidate = true;
    form.appendChild(el("p", null, g.form_text ? g.form_text : g.key === "menu" ? "Upload the menu you have now. You'll see it as a phone menu in " + g.count + " designs." : "Upload the menu you have now. You'll see a whole website built from it, in " + g.count + " designs."));
    // As on the website's Menus page (Dec 29, 2026): the no-hassle line, and a sample menu to open first.
    if (g.key === "menu") form.appendChild(el("p", "hy-no-hassle", "No sign-up, no sales call, no typing your menu in."));
    var how = howToVideo(g); if (how) form.appendChild(how);
    if (g.key === "menu") form.appendChild(button("Or open a sample menu first", "hy-link", function () { openWeb(SITE + "sample-menu.html"); }));
    function field(id, label, type, value, extra) {
      var l = el("label", null, label); l.setAttribute("for", id); form.appendChild(l);
      var i = el("input"); i.id = id; i.type = type; i.value = value || ""; for (var k in extra || {}) i.setAttribute(k, extra[k]); form.appendChild(i);
      return i;
    }
    // A seasonal generator can ask which occasion the menu is for (Christmas or New Year's Eve).
    var occasions = Array.isArray(g.occasions) ? g.occasions : [];
    if (occasions.length && !occasions.some(function (o) { return o.key === gen.occasion; })) gen.occasion = occasions[0].key;
    if (occasions.length > 1) {
      form.appendChild(el("p", "hy-file-label", g.occasion_label || "Which one is this menu for?"));
      var pickRow = el("div", "hy-toggle hy-toggle-in"); pickRow.setAttribute("role", "group"); pickRow.setAttribute("aria-label", g.occasion_label || "Occasion");
      var pickButtons = occasions.map(function (o) {
        var b = button(o.label, "hy-toggle-btn", function () { gen.occasion = o.key; pickButtons.forEach(function (x, i) { x.setAttribute("aria-pressed", String(occasions[i].key === gen.occasion)); }); });
        b.setAttribute("aria-pressed", String(o.key === gen.occasion)); pickRow.appendChild(b); return b;
      });
      form.appendChild(pickRow);
    } else if (occasions.length === 1) form.appendChild(el("p", "hy-muted", "For " + occasions[0].label + "."));
    var biz = field("hy-biz", "Business name", "text", me.business, { autocomplete: "organization", maxlength: "120" });
    var email = field("hy-email", "Email (we send you the link too)", "email", me.email, { autocomplete: "email", inputmode: "email", maxlength: "150" });
    var city = g.city ? field("hy-city", "City (optional: we look up your phone, address and hours)", "text", me.city, { autocomplete: "address-level2", maxlength: "80" }) : null;
    form.appendChild(el("p", "hy-file-label", (g.file_label || "Your menu") + ": a Word document, a PDF up to 20 MB, or a photo up to 5 MB"));
    // Word menus too, as on the site (MENU #355, Nov 25, 2026).
    var pick = el("input"); pick.type = "file"; pick.accept = ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,image/png,image/jpeg,image/webp"; pick.hidden = true; pick.id = "hy-file";
    var cam = el("input"); cam.type = "file"; cam.accept = "image/*"; cam.setAttribute("capture", "environment"); cam.hidden = true;
    var chosen = null; var fileName = el("p", "hy-muted", "No file chosen yet.");
    [pick, cam].forEach(function (input) {
      input.addEventListener("change", function () { chosen = input.files[0] || null; fileName.textContent = chosen ? "Chosen: " + (chosen.name || "photo") : "No file chosen yet."; });
      form.appendChild(input);
    });
    var row = el("div", "hy-row hy-wrap");
    row.appendChild(button("Choose file", "hy-btn hy-btn-ghost", function () { pick.click(); }));
    row.appendChild(button("Take a photo", "hy-btn hy-btn-ghost", function () { cam.click(); }));
    form.appendChild(row); form.appendChild(fileName);
    // Or a link to the menu (Nov 19, 2026): the worker finds it on the page (a photo in it, a PDF, the home page's
    // Menu link) and sends it back as a file. Only when this data offers the address (older data has no link_url).
    var link = data.link_url ? field("hy-link", "Or paste a link to your menu (your menu page or home page)", "url", "", { inputmode: "url", autocomplete: "url", maxlength: "2000", placeholder: "https://yourplace.com/menu" }) : null;
    // Already have a website? (mirrors MENU #415/#417, Dec 8, 2026): its own dropdown with their current website and
    // the Full site box, which rebuilds every page of it too in all the designs ($50 for each page beyond Home, Menu,
    // About and Contact, added at checkout).
    var currentField = null, full = null;
    if (g.key === "site") {
      var more = el("details", "hy-more"); more.appendChild(el("summary", null, "Already have a website? Rebuild it, every page (optional)"));
      var holder = form; form = more;
      currentField = field("hy-current", "Your current website, if you have one (we use its logo, photos, hours and links)", "text", me.website, { inputmode: "url", autocomplete: "url", maxlength: "300", placeholder: "www.yourplace.com" });
      var fullRow = el("label", "hy-check hy-full-opt"); full = el("input"); full.type = "checkbox"; full.id = "hy-full"; fullRow.appendChild(full);
      var fullText = el("span", null, "Full site: rebuild every page of my current website too "); fullText.appendChild(el("small", "hy-muted", "(takes a few minutes; Home, Menu, About and Contact are included, each extra page is $50)")); fullRow.appendChild(fullText);
      more.appendChild(fullRow);
      form = holder; form.appendChild(more);
    }
    var go = button(g.start, "hy-btn hy-btn-big"); go.type = "submit"; form.appendChild(go);
    var status = el("div", "hy-status" + (gen.error ? " is-error" : ""), gen.error || ""); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite"); form.appendChild(status);
    function say(text) { status.textContent = text || ""; status.className = "hy-status is-error"; }
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var b = biz.value.trim(), e = email.value.trim(), c = city ? city.value.trim() : "";
      if (!b) { say("Add your business name."); biz.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { say("Add an email address we can send the link to."); email.focus(); return; }
      // As on the site (MENU #297, Nov 16, 2026): a likely typo after the @ (gmial.com, .con) is pointed out once;
      // tapping again sends the address as typed.
      var typo = emailTypo(e);
      if (typo && form.getAttribute("data-typo-warned") !== e) { form.setAttribute("data-typo-warned", e); say("Did you mean " + typo + "? Fix the email, or tap again to use it as typed."); email.focus(); return; }
      var linkText = link ? link.value.trim() : "";
      // The website generator also reads their logo, photos and details from the site the link is on (Nov 19, 2026).
      function siteOf(text) { try { var u = new URL(/^https?:/i.test(text) ? text : "https://" + text); return /\.(pdf|jpe?g|png|webp)$/i.test(u.pathname) && /cdn|images|static|cloudfront|amazonaws/i.test(u.hostname) ? "" : u.origin; } catch (x) { return ""; } }
      if (!chosen && !linkText) { say(link ? "Choose your menu file, take a photo, or paste a link to your menu." : "Choose your menu file or take a photo."); return; }
      // As on the site (Nov 12, 2026): a PDF up to 20 MB, a photo up to 5 MB; a Word .docx up to 5 MB (MENU #355,
      // Nov 25, 2026). The server goes by the file name, so a Word file is known by its .docx ending as well as its type.
      if (chosen) {
        var cn = chosen.name || "", isPdf = chosen.type === "application/pdf" || /\.pdf$/i.test(cn);
        var isWord = chosen.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || /\.docx$/i.test(cn);
        if (/\.doc$/i.test(cn)) { say("That is an older Word file (.doc). In Word, choose Save As and pick Word Document (.docx) or PDF, then try again."); return; }
        if (!(isPdf || isWord || /^image\/(png|jpeg|webp)$/.test(chosen.type)) || !chosen.size || chosen.size > (isPdf ? 20 : 5) * 1024 * 1024) { say("Previews work from a Word document (.docx) or a photo (PNG, JPEG or WebP) up to 5 MB, or a PDF up to 20 MB."); return; }
      }
      var currentSite = currentField ? currentField.value.trim() : "";
      t.store.set("me", { business: b, email: e, city: c, website: currentSite || me.website || "" });
      // The wait takes the whole screen: the gear turning and what is happening now. It stays if the buyer looks at
      // another tab and comes back.
      gen.step = "busy"; gen.business = b; gen.error = "";
      show("preview");
      var requestId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
      function fail(text) { gen.error = text; gen.step = "form"; if (current === "preview") show("preview"); }
      // The file chosen, or the one found at the link.
      var menuFile = chosen ? Promise.resolve({ blob: chosen, name: chosen.name }) : fetch(data.link_url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: linkText }) }).then(function (r) {
        var type = (r.headers.get("Content-Type") || "").split(";")[0].trim();
        if (!r.ok || type === "application/json") return r.json().catch(function () { return null; }).then(function (j) { throw new Error((j && j.error) || "We couldn't read that link. Upload a photo or PDF of the menu instead."); });
        var name = r.headers.get("X-Menu-Name") || (type === "application/pdf" ? "menu.pdf" : "menu.jpg");
        return r.blob().then(function (blob) { return { blob: blob, name: name }; });
      }).catch(function (err) {
        // No menu (mirrors MENU #390/#391, Dec 2, 2026): a bar or venue with no food menu still gets its website, built
        // from its own site with private events where the menu would be. When the link turns up no menu, the website
        // generator just carries on without one.
        if (g.key === "site" && /couldn.t find a menu|no menu on it/i.test((err && err.message) || "") && siteOf(linkText)) return null;
        throw err;
      });
      var withoutMenu = false;
      menuFile.then(function (picked) {
        if (!picked) { withoutMenu = true; return null; }
        var f = picked.blob;
        var name = picked.name && /\.(docx|pdf|png|jpe?g|webp)$/i.test(picked.name) ? picked.name : "menu." + ({ "application/pdf": "pdf", "image/png": "png", "image/webp": "webp", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" }[f.type] || "jpg");
        var body = new FormData();
        body.append("payload", JSON.stringify({ type: "inquiry", purpose: "checkout", service: "Other project", name: b, business: b, email: e, notes: "Free " + noun(g) + " preview (Menu-made app" + (chosen ? "" : ", from a link") + ")", website: "", requestId: requestId }));
        body.append("document", f, name);
        return fetch(data.upload_url, { method: "POST", body: body });
      }).then(function (r) {
        if (!r) return;
        return r.json().catch(function () { return null; }).then(function (j) {
          if (!r.ok || !j || j.ok !== true) throw new Error(r.status === 429 ? "Too many tries. Please wait an hour and try again." : "Your menu couldn't be sent. Please try again.");
        });
      }).then(function () {
        return fetch(g.create_url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request_id: withoutMenu ? undefined : requestId, no_menu: withoutMenu || undefined, email: e, business: b, city: c, website: g.key === "site" ? currentSite || siteOf(linkText) : undefined, tracking: { campaign: "app" }, occasion: occasions.length ? gen.occasion : undefined }) })
          .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { return { r: r, j: j || {} }; }); });
      }).then(function (out) {
        var j = out.j, token = j.token || (/\/(?:view)\/([a-f0-9]{36})/.exec(j.url || j.start || "") || [])[1];
        if ((out.r.ok && j.ok && token) || (j.used && token)) {
          remember(g.key, token, b);
          if (full && full.checked && !j.used) { fullSite(g, token, b, currentSite || siteOf(linkText)); return; }
          gen = { kind: g.key, step: "studio", state: null, index: 0, error: "", token: token }; if (current === "preview") show("preview"); return;
        }
        fail(j.error || "Something went wrong making your preview. Please try again.");
      }).catch(function (err) { fail(err && err.message && !/fetch|network|load failed/i.test(err.message) ? err.message : "You need a connection to make a preview."); });
    });
    // In the order the website's pages have them (Dec 28, 2026): the menu generator is at the top, then its designs;
    // the website generator follows its sample designs.
    var gallery = g.designs ? designGallery(g.designs, function () { try { form.scrollIntoView({ behavior: "smooth", block: "start" }); biz.focus({ preventScroll: true }); } catch (e) {} }) : null;
    if (g.key === "menu") { s.appendChild(form); if (gallery) s.appendChild(gallery); return; }
    if (gallery) s.appendChild(gallery);
    s.appendChild(form);
    // Under the form, as on the website's Menus page (Dec 30, 2026): the 15 designs on a computer and a phone, and each
    // one as a sample menu to open.
    if (g.key === "menu") {
      s.appendChild(el("h3", "hy-label", "See the " + MENU_SAMPLES.length + " designs"));
      var showBox = el("div", "hy-card"); showBox.appendChild(siteShow(true)); showBox.appendChild(el("p", "hy-muted", "One sample cafe in every design. Tap one below to open it.")); s.appendChild(showBox);
      var strip = el("div", "hy-strip hy-sites");
      MENU_SAMPLES.forEach(function (d) {
        var b = el("button", "hy-strip-card"); b.type = "button"; b.setAttribute("aria-label", "Open the " + d[1] + " sample menu");
        var img = el("img"); img.src = SITE + "assets/menu-designs/" + d[0] + "-thumb.webp"; img.alt = ""; img.loading = "lazy"; b.appendChild(img);
        b.appendChild(el("strong", null, d[1]));
        b.addEventListener("click", function () { openWeb(SITE + "samples/menus/" + d[0] + ".html"); });
        strip.appendChild(b);
      });
      s.appendChild(strip);
    }
  }

  // The designs: the generated page fills the whole screen and the generator's three buttons sit in a bar at the
  // bottom, as the preview did on the website (owner, Nov 10, 2026: "I liked it better when the template examples
  // took up the whole screen with the buttons at the bottom rather than a window"). The app's tabs step aside.
  function studio(s, g) {
    var stage = el("div", "hy-full"); s.appendChild(stage);
    document.body.classList.add("hy-studio");
    function leave() { gen = { kind: null, step: "choose" }; show("preview"); }
    // The bottom bar: back, what is on screen, then the three buttons (none while there is nothing to act on).
    function toolbar(text, more) {
      var tools = el("div", "hy-tools");
      var top = el("div", "hy-tools-top");
      var back = el("button", "hy-icon-btn"); back.type = "button"; back.setAttribute("aria-label", "Back to the generators"); back.appendChild(icon("back"));
      back.addEventListener("click", leave);
      top.appendChild(back); top.appendChild(text); tools.appendChild(top);
      if (more) more(tools);
      return tools;
    }
    function message(node) {
      while (stage.firstChild) stage.removeChild(stage.firstChild);
      var mid = el("div", "hy-full-mid"); mid.appendChild(node); stage.appendChild(mid);
      stage.appendChild(toolbar(el("strong", null, g.title)));
    }
    function load() {
      message(busyScreen(["Opening your designs…"]));
      fetch(g.state_url + gen.token + (g.state_url.indexOf("menu-preview") >= 0 ? "?edit=1" : ""), { cache: "no-store" }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (st) {
        if (!document.body.contains(stage)) return;
        if (!st.ok || !Array.isArray(st.designs) || !st.designs.length) {
          if (st.ended) remember(g.key, null);
          var gone = el("div", "hy-card"); gone.appendChild(el("p", null, st.error || "Your preview couldn't be opened."));
          gone.appendChild(button(st.ended ? "Make a new preview" : "Try again", "hy-btn hy-btn-big", function () { if (st.ended) { gen.step = "form"; show("preview"); } else load(); }));
          message(gone); return;
        }
        gen.state = st;
        if (!gen.picked) { var at = st.designs.map(function (d) { return d.key; }).indexOf(st.design); gen.index = at < 0 ? 0 : at; gen.picked = true; }
        draw();
      }).catch(function () {
        if (!document.body.contains(stage)) return;
        var off = el("div", "hy-card"); off.appendChild(el("p", null, "You need a connection to see your designs.")); off.appendChild(button("Try again", "hy-btn hy-btn-big", load)); message(off);
      });
    }
    function draw() {
      var st = gen.state, d = st.designs[gen.index % st.designs.length];
      while (stage.firstChild) stage.removeChild(stage.firstChild);
      var wrap = el("div", "hy-frame");
      var wait = busyScreen(["Drawing " + d.label + "…"]); wait.classList.add("hy-frame-wait"); wrap.appendChild(wait);
      var frame = el("iframe"); frame.title = d.label + " design of your " + noun(g);
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.addEventListener("load", function () { if (wait.parentNode) wait.parentNode.removeChild(wait); });
      frame.src = d.url + (d.url.indexOf("?") < 0 ? "?" : "&") + "v=" + (gen.rev || 0);
      wrap.appendChild(frame);
      // What the full site came to (or why it stopped), once, over the first design.
      if (gen.note) {
        var note = el("div", "hy-full-note"); note.setAttribute("role", "status"); note.appendChild(el("p", null, gen.note));
        note.appendChild(button("OK", "hy-btn hy-btn-ghost", function () { gen.note = ""; if (note.parentNode) note.parentNode.removeChild(note); }));
        wrap.appendChild(note);
      }
      stage.appendChild(wrap);
      var label = el("p", "hy-design"); label.appendChild(el("strong", null, "Design " + (gen.index % st.designs.length + 1) + " of " + st.designs.length + ": " + d.label)); label.appendChild(el("span", "hy-muted", " · " + d.blurb));
      stage.appendChild(toolbar(label, function (tools) {
        var two = el("div", "hy-tools-row");
        two.appendChild(button(st.next_label || "Next design", st.kind === "menu" ? "hy-btn hy-btn-next" : "hy-btn hy-btn-ghost", function () { gen.index = (gen.index + 1) % st.designs.length; draw(); }));
        two.appendChild(button("Customize", "hy-btn hy-btn-ghost", function () { customize(); }));
        tools.appendChild(two);
        tools.appendChild(button(st.choose_label || "Choose this design", "hy-btn hy-btn-big", function () { openWeb(d.choose_url); }));
        // MΞNU free plan (Nov 14, 2026): "Start free: Classic design" emails the confirm link; same as the website.
        if (st.free && st.free.url) tools.appendChild(button(st.free.label, "hy-btn hy-btn-ghost hy-btn-free", function () { startFree(st.free); }));
      }));
    }
    function startFree(free) {
      if (free.live) { openWeb("https://menu-made.com/account.html"); return; }
      message(busyScreen(["Sending your link…"]));
      fetch(free.url, { method: "POST", headers: { Accept: "application/json" } }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (out) {
        if (!document.body.contains(stage)) return;
        var card = el("div", "hy-card");
        card.appendChild(el("h2", null, out.ok ? "Check your email" : "That didn't work"));
        card.appendChild(el("p", null, out.message || out.error || "Please try again in a minute."));
        if (out.ok && !out.live) card.appendChild(el("p", "hy-muted", free.note || ""));
        card.appendChild(button("Back to your designs", "hy-btn hy-btn-big", function () { draw(); }));
        message(card);
      }).catch(function () {
        if (!document.body.contains(stage)) return;
        var off = el("div", "hy-card"); off.appendChild(el("p", null, "You need a connection for this.")); off.appendChild(button("Back to your designs", "hy-btn hy-btn-big", function () { draw(); })); message(off);
      });
    }
    // The Customize sheet's "Items and prices": closed until tapped (then only a changed menu is sent); value = the
    // edited menu as JSON, or "" when it was never opened.
    function menuItemsEditor(f) {
      var wrap = el("div", "hy-items"), opened = false, menu = null, list = el("div", "hy-items-list");
      var toggle = button(f.label + " \u25be", "hy-btn hy-btn-ghost hy-items-toggle", function () {
        if (opened) { list.hidden = !list.hidden; return; }
        opened = true; menu = JSON.parse(JSON.stringify(f.value || { sections: [], notes: "" })); draw();
      });
      wrap.appendChild(toggle);
      if (f.hint) wrap.appendChild(el("p", "hy-hint", f.hint));
      wrap.appendChild(list);
      function field(label, value, max, onIn, area) {
        var l = el("label", "hy-items-f"); l.appendChild(el("span", null, label));
        var i = el(area ? "textarea" : "input", area ? "hy-textarea" : null); if (!area) i.type = "text"; else i.rows = 2; i.maxLength = max; i.value = value || "";
        i.addEventListener("input", function () { onIn(i.value); }); l.appendChild(i); return l;
      }
      // Diet and allergen marks (owner, Nov 18, 2026), the same as the website's Customize window.
      var MARKS = [["V", "Vegetarian"], ["VG", "Vegan"], ["GF", "Gluten-free"], ["DF", "Dairy-free"], ["HOT", "Spicy"], ["MI", "Contains milk"], ["EG", "Contains eggs"], ["FI", "Contains fish"], ["SH", "Contains shellfish"], ["TN", "Contains tree nuts"], ["PN", "Contains peanuts"], ["WH", "Contains wheat"], ["SO", "Contains soy"], ["SE", "Contains sesame"], ["N", "Contains nuts"]];
      function marks(it) {
        var w = el("div", "hy-items-marks"); w.appendChild(el("span", "hy-hint", "Diet and allergen marks"));
        MARKS.forEach(function (m) {
          var l = el("label", "hy-items-mark"), b = el("input"); b.type = "checkbox"; b.checked = (it.tags || []).indexOf(m[0]) >= 0;
          b.addEventListener("change", function () {
            var on = (it.tags || []).filter(function (c) { return c !== m[0]; }); if (b.checked) on.push(m[0]);
            it.tags = MARKS.map(function (x) { return x[0]; }).filter(function (c) { return on.indexOf(c) >= 0; });
          });
          l.appendChild(b); l.appendChild(document.createTextNode(" " + m[1])); w.appendChild(l);
        });
        return w;
      }
      function draw() {
        list.textContent = "";
        menu.sections.forEach(function (sec, si) {
          var box = el("div", "hy-items-sec");
          box.appendChild(field("Section", sec.name, 120, function (v) { sec.name = v; }));
          sec.items.forEach(function (it, ii) {
            var row = el("div", "hy-items-row"), top = el("div", "hy-items-top");
            top.appendChild(field("Item", it.name, 200, function (v) { it.name = v; }));
            top.appendChild(field("Price", it.price, 80, function (v) { it.price = v; }));
            row.appendChild(top);
            row.appendChild(field("Description", it.description, 600, function (v) { it.description = v; }, true));
            row.appendChild(marks(it));
            row.appendChild(button("Remove item", "hy-link hy-items-x", function () { sec.items.splice(ii, 1); draw(); }));
            box.appendChild(row);
          });
          box.appendChild(button("Add an item", "hy-link", function () { sec.items.push({ name: "", description: "", price: "" }); draw(); }));
          list.appendChild(box);
        });
        list.appendChild(button("Add a section", "hy-link", function () { menu.sections.push({ name: "", items: [{ name: "", description: "", price: "" }] }); draw(); }));
      }
      return { node: wrap, get value() { return opened && menu ? JSON.stringify(menu) : ""; } };
    }
    // Customize (Dec 27, 2026): the website's own panel, opened inside the design on screen, so both are always the same
    // (booking-api/src/marketing/customize-form.js). The app's older form is the fallback if the page doesn't answer.
    function customize() {
      var frame = stage.querySelector("iframe"), opened = false;
      if (!frame || !frame.contentWindow) { customizeForm(); return; }
      function hear(ev) {
        if (ev.source !== frame.contentWindow || !ev.data) return;
        if (ev.data.type === "mm-customize-open") { opened = true; stage.classList.add("hy-customizing"); }
        if (ev.data.type === "mm-customize-done") { stop(); if (ev.data.reload && document.body.contains(stage)) { gen.rev = (gen.rev || 0) + 1; load(); } }
      }
      function stop() { window.removeEventListener("message", hear); stage.classList.remove("hy-customizing"); }
      window.addEventListener("message", hear);
      frame.contentWindow.postMessage({ type: "mm-customize" }, "*");
      setTimeout(function () { if (opened) return; stop(); if (document.body.contains(frame)) customizeForm(); }, 1500);
    }
    function customizeForm() {
      var st = gen.state, c = st.customize, d = st.designs[gen.index % st.designs.length];
      var sheet = el("div", "hy-sheet"); sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", c.title);
      var box = el("form", "hy-sheet-box hy-form"); box.noValidate = true;
      var head = el("div", "hy-plan-top"); head.appendChild(el("h2", null, c.title));
      var x = button("Close", "hy-link", function () { close(); }); head.appendChild(x); box.appendChild(head);
      if (!c.left) box.appendChild(el("p", "hy-status is-error", "This preview has been updated as many times as a free preview allows."));
      var inputs = [];
      (c.fields || []).forEach(function (f, n) {
        if (f.group) { box.appendChild(el("h3", "hy-label hy-label-in hy-sheet-group", f.group)); return; }
        // Items and prices (Nov 14, 2026): the menu as read, edited here before Make it live; sent as menu_json.
        if (f.type === "menu") { var ed = menuItemsEditor(f); box.appendChild(ed.node); inputs.push({ f: f, input: ed }); return; }
        var id = "hy-c-" + n, input;
        if (f.type === "checkbox") {
          var row = el("label", "hy-check"); input = el("input"); input.type = "checkbox"; input.checked = f.value === true; row.appendChild(input); row.appendChild(el("span", null, f.label)); box.appendChild(row);
        } else {
          var l = el("label", null, f.label); l.setAttribute("for", id); box.appendChild(l);
          if (f.type === "select") { input = el("select"); (f.options || []).forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; input.appendChild(op); }); input.value = f.value; }
          else if (f.type === "textarea") { input = el("textarea", "hy-textarea"); input.rows = 4; input.value = f.value || ""; if (f.max) input.maxLength = f.max; }
          else if (f.type === "file") { input = el("input"); input.type = "file"; input.accept = f.accept || "image/*"; if (f.multiple) input.multiple = true; }
          else if (f.type === "color") { input = el("input", "hy-color"); input.type = "color"; input.value = f.value || "#00a7b5"; }
          else { input = el("input"); input.type = "text"; input.value = f.value || ""; if (f.max) input.maxLength = f.max; if (f.input) { input.setAttribute("inputmode", f.input); if (f.input !== "url") input.type = f.input; } }
          input.id = id; box.appendChild(input);
          if (f.hint) box.appendChild(el("p", "hy-hint", f.hint));
        }
        var it = { f: f, input: input, removed: false };
        if (f.type === "file" && f.measure) box.appendChild(logoRow(it));
        // Picking a color turns "Use it" on (Dec 27, 2026: the color was dropped when the box was missed).
        if (f.name === "use_brand") inputs.forEach(function (o) {
          if (o.f.name === "brand") ["input", "change"].forEach(function (ev) { o.input.addEventListener(ev, function () { input.checked = true; }); });
        });
        inputs.push(it);
      });
      // The logo in use (or just chosen), small, with Remove / Undo, as in the website's Customize window.
      function logoRow(it) {
        var f = it.f, i = it.input, row = el("div", "hy-logo-row"), pic = el("img"), words = el("span"); pic.alt = "";
        var act = button("Remove", "hy-link", function () { if (i.files && i.files[0]) i.value = ""; else it.removed = !it.removed; paint(); });
        row.appendChild(pic); row.appendChild(words); row.appendChild(act);
        function paint() {
          var file = i.files && i.files[0];
          row.hidden = !file && !f.current; if (row.hidden) return;
          // Read as data:, not blob: (installed apps' index.html allows only https: and data: pictures).
          if (file) { var read = new FileReader(); read.onload = function () { if (i.files && i.files[0] === file) pic.src = read.result; }; read.readAsDataURL(file); } else pic.src = f.current;
          pic.style.opacity = it.removed && !file ? ".35" : "";
          words.textContent = file ? "New logo, added when you update" : it.removed ? "Removed when you update" : "Your logo now";
          act.textContent = file ? "Cancel" : it.removed ? "Undo" : "Remove";
        }
        i.addEventListener("change", function () {
          var file = i.files && i.files[0], bad = ""; if (file) clearError();
          if (file && ["image/png", "image/jpeg", "image/webp"].indexOf(file.type) < 0) bad = "The logo has to be a PNG, JPG or WebP image.";
          else if (file && f.max_bytes && file.size > f.max_bytes) bad = "That logo is over " + Math.round(f.max_bytes / 104857.6) / 10 + " MB. Try a smaller PNG or JPG.";
          if (bad) { i.value = ""; fail(bad, "logo"); } else if (file) it.removed = false;
          paint();
        });
        paint(); return row;
      }
      // A mistake is shown beside its field; anything else goes under the button.
      var wrong = null;
      function clearError() { if (wrong && wrong.parentNode) wrong.parentNode.removeChild(wrong); wrong = null; msg.textContent = ""; msg.className = "hy-status"; }
      function fail(text, name) {
        clearError();
        var at = inputs.filter(function (o) { return o.f.name === name; })[0], node = at && (at.input.node || at.input);
        if (!node || !node.parentNode) { msg.textContent = text; msg.className = "hy-status is-error"; msg.scrollIntoView({ block: "center" }); return; }
        wrong = el("p", "hy-status is-error", text); wrong.setAttribute("role", "alert");
        node.parentNode.insertBefore(wrong, node.nextSibling); wrong.scrollIntoView({ block: "center" });
      }
      var msg = el("p", "hy-status"); msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
      var send = button(c.submit || "Update the designs", "hy-btn hy-btn-big"); send.type = "submit"; send.disabled = !c.left;
      box.appendChild(send); box.appendChild(msg);
      sheet.appendChild(box); document.body.appendChild(sheet); document.body.classList.add("hy-sheet-open");
      function close() { if (sheet.parentNode) sheet.parentNode.removeChild(sheet); document.body.classList.remove("hy-sheet-open"); }
      box.addEventListener("submit", function (ev) {
        ev.preventDefault(); clearError();
        var body = new FormData(); body.append("design", d.key);
        var logo = null, tooMany = "";
        inputs.forEach(function (it) {
          var f = it.f, i = it.input;
          if (f.type === "file") {
            var files = Array.prototype.slice.call(i.files || []);
            if (f.max_files && files.length > f.max_files) tooMany = "Choose up to " + f.max_files + " photos.";
            files.forEach(function (file) { body.append(f.name, file, file.name || f.name); });
            if (f.measure && files[0]) logo = files[0]; else if (f.remove && it.removed) body.append(f.remove, "1");
          } else if (f.type === "checkbox") { if (i.checked) body.append(f.name, "1"); else if (f.off != null) body.append(f.name, f.off); }
          else body.append(f.name, i.value);
        });
        if (tooMany) { fail(tooMany, "photos"); return; }
        box.hidden = true; var wait = busyScreen([c.busy || "Updating your designs…"]); wait.classList.add("hy-sheet-box"); sheet.appendChild(wait);
        measureLogo(logo).then(function (info) {
          body.append("logo_info", info);
          return fetch(c.url, { method: "POST", body: body, headers: { Accept: "application/json" } });
        }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (j) {
          if (j.ok) { gen.rev = (gen.rev || 0) + 1; close(); load(); return; }
          if (wait.parentNode) wait.parentNode.removeChild(wait); box.hidden = false;
          fail(j.error || "That didn't update. Please try again.", j.field);
        }).catch(function () { if (wait.parentNode) wait.parentNode.removeChild(wait); box.hidden = false; msg.textContent = "You need a connection to update your designs."; msg.className = "hy-status is-error"; });
      });
    }
    if (gen.state) draw(); else load();
  }

  // The 12 website designs, as on the website's home page (Dec 28, 2026): real sample sites in menu-made.com/samples/,
  // pictures in menu-made.com/assets/designs/ (tools/site-showcase/make.mjs). Same order as showcase.js.
  var SITE = "https://menu-made.com/";
  var SITE_DESIGNS = [["bistro", "Bistro"], ["night", "Night Market"], ["pop", "Café Pop"], ["trattoria", "Trattoria"], ["coastal", "Coastal"], ["neon", "Neon"], ["fresh", "Fresh"], ["studio", "Noren"], ["farmhouse", "Farmhouse"], ["lounge", "Lounge"], ["taproom", "Taproom"], ["fine", "Fine Dining"]];
  // The 15 menu designs, as on the website's Menus page (Dec 30, 2026): sample menus in samples/menus/, pictures in
  // assets/menu-designs/ (tools/menu-showcase/make.mjs).
  var MENU_SAMPLES = [["sitebistro", "Bistro"], ["sitenight", "Night Market"], ["pop", "Café Pop"], ["trattoria", "Trattoria"], ["coastal", "Coastal"], ["neon", "Neon"], ["fresh", "Fresh"], ["sitenoren", "Noren"], ["farmhouse", "Farmhouse"], ["lounge", "Lounge"], ["taproom", "Taproom"], ["sitefine", "Fine Dining"], ["garden", "Garden"], ["diner", "Diner"], ["yours", "Original"]];
  // One sample cafe on a computer and a phone, changing design every few seconds; tap it to stop or start. It never
  // starts for people who ask for less motion, and ends by itself when Home is left.
  function siteShow(menus) {
    var list = menus ? MENU_SAMPLES : SITE_DESIGNS, pics = menus ? "assets/menu-designs/" : "assets/designs/";
    var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var box = el("button", "hy-show"); box.type = "button";
    var desk = el("span", "hy-show-desk"), phone = el("span", "hy-show-phone"); box.appendChild(desk); box.appendChild(phone);
    var i = 0, playing = !calm, timer = null;
    function put(screen, kind) {
      var img = el("img", "is-next"); img.alt = "";
      img.onload = function () {
        var old = [].slice.call(screen.children); screen.appendChild(img); void img.offsetWidth; img.classList.remove("is-next");
        setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, 650);
      };
      img.src = SITE + pics + list[i][0] + "-" + kind + ".webp";
    }
    function draw() { put(desk, "desktop"); put(phone, "phone"); }
    function label() { box.setAttribute("aria-label", "One sample cafe in " + list.length + (menus ? " menu" : " website") + " designs. Tap to " + (playing ? "pause" : "play")); }
    function next() {
      clearTimeout(timer); if (!playing) return;
      timer = setTimeout(function () {
        if (!document.body.contains(box)) return;
        if (!document.hidden) { i = (i + 1) % list.length; draw(); }
        next();
      }, 4500);
    }
    box.addEventListener("click", function () { playing = !playing; label(); next(); });
    draw(); label(); next();
    return box;
  }

  var SERVICES = {
    home: function (s) {
      s.appendChild(header());
      // In season: the holiday banner, first thing on Home (as the strip on the website's home page).
      seasonal().forEach(function (g) {
        if (!g.strip) return;
        var strip = el("button", "hy-holiday-strip"); strip.type = "button";
        var line = el("span", "hy-holiday-line"); line.appendChild(el("strong", null, g.strip.lead + " ")); line.appendChild(document.createTextNode(g.strip.text)); strip.appendChild(line);
        strip.appendChild(el("span", "hy-holiday-go", saved(g.key) ? "Open my preview" : g.strip.action || "Try it free"));
        strip.addEventListener("click", function () { openGenerator(g.key); });
        s.appendChild(strip);
      });
      var h = data.hero || {};
      var hero = el("div", "hy-hero hy-home");
      hero.appendChild(siteShow());
      hero.appendChild(el("p", "hy-pill", data.tagline));
      hero.appendChild(el("h2", null, h.title));
      if (h.text) hero.appendChild(el("p", "hy-lead", h.text));
      s.appendChild(hero);
      var gens = data.generators || [];
      if (gens.length) {
        s.appendChild(el("h3", "hy-label", "Start here, free"));
        var grid = el("div", "hy-duo");
        gens.forEach(function (g) {
          var b = el("button", "hy-duo-card"); b.type = "button";
          // Each card ends in a filled button so it reads as something to tap (owner, Nov 10, 2026: "needs to be more
          // intuitive that those are buttons"). The whole card is the button; no arrows (his rule for both sites).
          var top = el("span", "hy-duo-top"); top.appendChild(icon(g.key === "menu" ? "preview" : "work", 28)); top.appendChild(el("span", "hy-pill", g.count + " designs")); b.appendChild(top);
          b.appendChild(el("strong", null, g.title)); b.appendChild(el("span", "hy-muted", g.text));
          b.appendChild(el("span", "hy-duo-go", saved(g.key) ? "Open my preview" : "Try it free"));
          b.addEventListener("click", function () { openGenerator(g.key); });
          grid.appendChild(b);
        });
        s.appendChild(grid);
      } else s.appendChild(button(h.action || "Try a free preview", "hy-btn hy-btn-big", function () { show("preview"); }));
      s.appendChild(el("h3", "hy-label", "How it works"));
      var list = el("ol", "hy-steps");
      (data.steps || []).forEach(function (step, i) {
        var li = el("li"); var b = el("div", "hy-step");
        // The same three moving pictures as the website's home page (Dec 28, 2026).
        if (data.steps.length === STEP_PICS.length) {
          b.className += " hy-step-pic";
          b.appendChild(stepPic(STEP_PICS[i]));
        }
        b.appendChild(el("span", "hy-num", String(i + 1)));
        var txt = el("span", "hy-step-text"); txt.appendChild(el("strong", null, step.title)); txt.appendChild(el("span", "hy-muted", step.text));
        b.appendChild(txt); li.appendChild(b); list.appendChild(li);
      });
      s.appendChild(list); playSteps(s, list);
      // The menu plans come right after the three steps, as on the website's home page (Dec 28, 2026).
      if ((data.plans || []).length) {
        var low = data.plans.reduce(function (m, p) { return Math.min(m, p.month_cents || m); }, Infinity);
        var plan = el("div", "hy-card");
        plan.appendChild(el("strong", null, "Keep it running"));
        plan.appendChild(el("p", "hy-muted", "Plans keep your menu, Google profile and website up to date" + (isFinite(low) ? ", from " + money(low) + " a month." : ".")));
        plan.appendChild(button("See the plans", "hy-btn hy-btn-ghost hy-btn-big", function () { show("plans"); }));
        s.appendChild(plan);
      }
      s.appendChild(el("h3", "hy-label", "Need the whole website?"));
      s.appendChild(el("p", "hy-muted hy-show-note", "One sample cafe in 12 designs. Open one and tap around."));
      var sites = el("div", "hy-strip hy-sites");
      SITE_DESIGNS.forEach(function (d) {
        var b = el("button", "hy-strip-card"); b.type = "button"; b.setAttribute("aria-label", "Open the " + d[1] + " sample website");
        var img = el("img"); img.src = SITE + "assets/designs/" + d[0] + "-thumb.webp"; img.alt = ""; img.loading = "lazy"; b.appendChild(img);
        b.appendChild(el("strong", null, d[1]));
        b.addEventListener("click", function () { openWeb(SITE + "samples/" + d[0] + "/"); });
        sites.appendChild(b);
      });
      s.appendChild(sites);
      if ((data.work || []).length) {
        s.appendChild(el("h3", "hy-label", "Made by Menu-made"));
        var strip = el("div", "hy-strip");
        data.work.forEach(function (w) {
          var b = el("button", "hy-strip-card"); b.type = "button";
          var img = el("img"); img.src = w.image; img.alt = ""; img.loading = "lazy"; b.appendChild(img);
          b.appendChild(el("strong", null, w.title)); b.appendChild(el("span", "hy-muted", w.text));
          b.addEventListener("click", function () { account = "work"; show("account"); });
          strip.appendChild(b);
        });
        s.appendChild(strip);
      }
      s.appendChild(pushCard("News from Menu-made", "Get a notification when there's something new."));
    },
    preview: function (s) {
      document.body.classList.remove("hy-studio");
      var g = gen.kind ? genSpec(gen.kind) : null;
      if (!g) { gen = { kind: null, step: "choose" }; chooser(s); return; }
      if (inSeason(g)) { document.body.classList.add("hy-xmas"); if (newYear() && !document.querySelector("body > .hy-fireworks")) fireworks(document.body, "hy-fireworks"); }
      if (gen.step === "studio" && gen.token) { studio(s, g); return; }
      if (gen.step === "busy") { s.appendChild(header(g.title, gen.business || "")); s.appendChild(busyScreen(gen.line ? [gen.line] : g.busy || ["Working…"], gen.line ? "A few minutes: every page of your website is read and rebuilt in each design." : g.wait)); return; }
      genForm(s, g); gen.error = "";
    },
    plans: function (s) {
      // A plain opening, as on the website's Pricing page (Dec 28, 2026): what the plans are and where they start.
      var from = (data.plans || []).reduce(function (m, p) { return Math.min(m, p.month_cents || m); }, Infinity);
      s.appendChild(header("Pricing", isFinite(from) ? "Online menu plans from " + money(from) + "/mo" : "Every plan starts with your menu"));
      var toggle = el("div", "hy-toggle"); toggle.setAttribute("role", "group"); toggle.setAttribute("aria-label", "Billing");
      [["month", "Monthly"], ["year", "Yearly, 2 months free"]].forEach(function (o) {
        var b = button(o[1], "hy-toggle-btn", function () { interval = o[0]; show("plans", { keep: true }); });
        b.setAttribute("aria-pressed", String(interval === o[0])); toggle.appendChild(b);
      });
      s.appendChild(toggle);
      if (!data.plans.length) s.appendChild(el("div", "hy-card", "Plans will show here soon."));
      // MΞNU Max (offer BUNDLE_PREMIUM) is the featured plan on the site, so it starts selected (Nov 19, 2026).
      if (!chosenPlan && data.plans.length) chosenPlan = (data.plans.filter(function (p) { return p.code === "BUNDLE_PREMIUM"; })[0] || data.plans[Math.min(1, data.plans.length - 1)]).code;
      data.plans.forEach(function (plan) {
        var b = el("button", "hy-plan"); b.type = "button"; b.setAttribute("aria-pressed", String(chosenPlan === plan.code));
        var top = el("span", "hy-plan-top"); top.appendChild(el("strong", null, plan.name));
        var price = interval === "year" && plan.year_cents ? money(plan.year_cents) + "/yr" : money(plan.month_cents) + "/mo";
        top.appendChild(el("strong", null, price)); b.appendChild(top);
        // What the plan makes, as pictured on the website's Pricing page (Dec 28, 2026; Pro shows a website since Dec 29).
        var shot = { MENU_PLUS: "plus", MENU_PRO: "pro", BUNDLE_PREMIUM: "max" }[plan.code];
        if (shot) { var pic = el("img", "hy-plan-pic hy-plan-pic-" + shot); pic.src = "https://menu-made.com/assets/" + (shot === "pro" ? "designs/bistro-desktop" : "plans/" + shot) + ".webp"; pic.alt = ""; pic.width = 880; pic.height = 600; pic.loading = "lazy"; pic.addEventListener("error", function () { pic.remove(); }); b.insertBefore(pic, top); }
        if (plan.description) b.appendChild(el("span", "hy-muted", plan.description));
        b.addEventListener("click", function () { chosenPlan = plan.code; show("plans", { keep: true }); });
        s.appendChild(b);
      });
      var plan = data.plans.filter(function (p) { return p.code === chosenPlan; })[0];
      if (plan) {
        var box = el("div", "hy-card hy-checkout");
        box.appendChild(el("p", "hy-muted", "Checkout opens Menu-made's secure checkout inside the app. " + (data.plans_note || "")));
        box.appendChild(button("Checkout with " + plan.name, "hy-btn hy-btn-big", function () { openWeb(interval === "year" ? plan.checkout_year : plan.checkout_month); }));
        s.appendChild(box);
      }
    },
    account: function (s) {
      function sub(title, text) {
        var bar = el("div", "hy-bar");
        var back = el("button", "hy-icon-btn"); back.type = "button"; back.setAttribute("aria-label", "Back to Account"); back.appendChild(icon("back"));
        back.addEventListener("click", function () { account = null; show("account"); });
        bar.appendChild(back); bar.appendChild(el("strong", null, title)); s.appendChild(bar);
        if (text) s.appendChild(el("p", "hy-muted hy-pad", text));
      }
      if (account === "services" && (data.services || []).length) {
        sub("All services", "Everything Menu-made does, with today's prices.");
        data.services.forEach(function (v) {
          var card = el("div", "hy-plan");
          var top = el("span", "hy-plan-top"); top.appendChild(el("strong", null, v.name)); top.appendChild(el("strong", null, v.price)); card.appendChild(top);
          if (v.text) card.appendChild(el("span", "hy-muted", v.text));
          s.appendChild(card);
        });
        var go = el("div", "hy-card"); go.appendChild(el("p", "hy-muted", "Plans bundle these for less."));
        go.appendChild(button("See the plans", "hy-btn hy-btn-big", function () { account = null; show("plans"); })); s.appendChild(go);
        return;
      }
      if (account === "work" && (data.work || []).length) {
        sub("Our work", "Sites and menus we've made.");
        data.work.forEach(function (w) {
          var card = el("div", "hy-card hy-work-card");
          var img = el("img"); img.src = w.image; img.alt = w.title + ": " + w.text; img.loading = "lazy"; card.appendChild(img);
          card.appendChild(el("strong", null, w.title)); card.appendChild(el("p", "hy-muted", w.text));
          s.appendChild(card);
        });
        return;
      }
      account = null;
      s.appendChild(header("Account", "Your orders, plans and help"));
      var list = el("div", "hy-list");
      data.links.forEach(function (l) {
        var b = el("button", "hy-list-item"); b.type = "button";
        b.appendChild(el("strong", null, l.label)); b.appendChild(el("span", "hy-muted", l.text));
        b.addEventListener("click", function () {
          if (l.screen && (data[l.screen] || []).length) { account = l.screen; show("account"); }
          else if (l.mailto) window.location.href = "mailto:" + l.mailto;
          else openWeb(l.url);
        });
        list.appendChild(b);
      });
      s.appendChild(list);
      s.appendChild(pushCard("Notifications", "Hear when there's something new."));
      if (data.theme === "menumade") s.appendChild(statsPhoneCard());
    }
  };

  // Owner stats (stage 15, Nov 17, 2026): a business owner gets their menu's weekly views and QR scans on this phone.
  // The email gets a link that confirms this phone, so nobody can ask for someone else's numbers.
  function statsPhoneCard() {
    var card = el("div", "hy-card hy-form");
    function draw() {
      while (card.firstChild) card.removeChild(card.firstChild);
      var sent = t.store.get("push-sent-v2") || {};
      card.hidden = !push.plugin || push.state !== "on" || !sent.token;
      if (card.hidden) return;
      card.appendChild(el("strong", null, "Your menu's numbers on this phone"));
      card.appendChild(el("p", "hy-muted", "Have a live menu with us? Every Monday, get last week's menu views and QR scans here."));
      var mail = el("input"); mail.type = "email"; mail.placeholder = "Your Menu-Made email"; mail.autocomplete = "email"; mail.setAttribute("aria-label", "Your Menu-Made email");
      card.appendChild(mail);
      var msg = el("p", "hy-muted");
      var go = button("Send them to this phone", "hy-btn", function () {
        var email = String(mail.value || "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Type the email you use with Menu-Made."; return; }
        go.disabled = true; msg.textContent = "Sending…";
        t.api("menu-stats/link", { email: email, token: sent.token }).then(function (r) {
          go.disabled = false;
          msg.textContent = r.ok ? (r.message || "Check your email for a link.") : (r.error || "That didn't go through. Try again.");
        }).catch(function () { go.disabled = false; msg.textContent = "That didn't go through. Try again."; });
      });
      card.appendChild(go); card.appendChild(msg);
    }
    push.listeners.push(draw); draw();
    return card;
  }

  // ---- Nino (shop) ----
  function productCard(p) {
    var b = el("button", "hy-tile"); b.type = "button";
    var img = el("img"); img.src = p.image; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
    if (p.accent) img.style.background = p.accent + "22";
    b.appendChild(img);
    if (p.early) b.appendChild(el("span", "hy-badge", "App first"));
    b.appendChild(el("strong", null, p.title));
    b.appendChild(el("span", "hy-muted", (p.category ? p.category + " · " : "") + "From " + money(p.price_cents)));
    b.addEventListener("click", function () { show("shop", { product: p.slug }); });
    return b;
  }
  // ---- Nino: buying inside the app (owner, Nov 10, 2026: "when you tap a color nothing happens ... the cart is only on
  // the site so buyers have to go back and forth"). The product, color, size and quantity are picked on this screen,
  // the cart lives in the app, delivery prices come from the shop, and only Stripe's payment page opens in the in-app
  // browser. Prices shown here are the shop's; its checkout re-reads every one before charging.
  var CART_KEY = "nino-cart", MAX_EACH = 10, MAX_UNITS = 50, MAX_LINES = 20;
  var picks = {}, designs = {}, step = "cart", addr = null, quote = null, rateId = null, attempt = null, thanks = null, countries = null, cartNote = "";
  function cartItems() {
    var c = t.store.get(CART_KEY);
    return (Array.isArray(c) ? c : []).filter(function (i) { return i && /^\d{1,20}$/.test(i.variant_id) && /^\d{1,20}$/.test(i.product_id) && i.quantity >= 1 && i.quantity <= MAX_EACH; });
  }
  function cartUnits(items) { return (items || cartItems()).reduce(function (n, i) { return n + i.quantity; }, 0); }
  function cartTotal(items) { return items.reduce(function (n, i) { return n + i.price_cents * i.quantity; }, 0); }
  function cartBadge() {
    var tab = document.getElementById("hy-t-cart"); if (!tab) return;
    var dot = tab.querySelector(".hy-tabcount"); var n = cartUnits();
    if (!dot) { dot = el("span", "hy-tabcount"); tab.appendChild(dot); }
    dot.textContent = n ? String(n) : ""; dot.hidden = !n;
    tab.setAttribute("aria-label", n ? "Cart, " + n + (n === 1 ? " item" : " items") : "Cart");
  }
  // A changed cart needs new delivery prices (the shop ties a quote to the exact cart).
  function saveCart(items) { t.store.set(CART_KEY, items); quote = null; rateId = null; attempt = null; if (step === "rates") step = "address"; cartBadge(); }
  function cartPayload(items) { return items.map(function (i) { return { product_id: i.product_id, variant_id: i.variant_id, quantity: i.quantity }; }); }
  // Owner, Nov 29, 2026: same schedule as the website's featured design (NinoSite site.js seasonalFeatureTitle): Krampus
  // Christmas through Dec 5, then a different seasonal design each day through New Year's Eve, Pacific time.
  function seasonalFeatureTitle() {
    var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).split("-").map(Number);
    var y = parts[0], m = parts[1], d = parts[2];
    if (y !== 2026 || m < 11 || (m === 11 && d < 29)) return "";
    if (m === 11 || d <= 5) return "Krampus Christmas";
    if (d === 25) return "December 25";
    if (d === 31) return "Champagne + Candy Canes";
    var rotation = ["Xmas Yeti", "Snowmies", "Merry Santa", "Skullflake", "Holiday Holly", "Santa Biker", "’Tis the Season", "Grinch: Make Christmas Great Again", "Champagne + Candy Canes"];
    return rotation[(d - 6) % rotation.length];
  }
  function loadDesign(id) {
    var hit = designs[id];
    if (hit && Date.now() - hit.at < 300000) return Promise.resolve(hit.value);
    return fetch(data.fans_api + "/api/app/design/" + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok || !Array.isArray(d.options) || !d.options.length) throw new Error("design");
      designs[id] = { at: Date.now(), value: d };
      return d;
    });
  }
  function stepper(value, max, onChange) {
    var box = el("div", "hy-qty"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Quantity");
    var less = button("−", "hy-qty-btn", function () { if (value > 1) { value--; draw(); onChange(value); } }); less.setAttribute("aria-label", "One fewer");
    var out = el("span", "hy-qty-n"); out.setAttribute("aria-live", "polite");
    var more = button("+", "hy-qty-btn", function () { if (value < max) { value++; draw(); onChange(value); } }); more.setAttribute("aria-label", "One more");
    function draw() { out.textContent = String(value); less.disabled = value <= 1; more.disabled = value >= max; }
    box.appendChild(less); box.appendChild(out); box.appendChild(more); draw();
    return box;
  }
  // Every picture in the Nino app zooms (owner, Nov 15, 2026: "Need to be able to zoom all images in the Nino app and
  // site"): a tap on any picture that isn't itself a button or link (those open their design or piece, whose picture
  // then zooms) opens the same full-screen viewer as the product photo. Bars, logos, loaders and icons are left out.
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!data || data.kind !== "shop" || !t || t.tagName !== "IMG" || t.classList.contains("hy-zoomable")) return;
    if (t.closest("button, a, [role=button], .hy-bar, .hy-zoom, .hy-loader, .hy-inline-loader, .hy-sheet, .hy-intro, nav")) return;
    if ((t.naturalWidth || 0) < 120 || (t.getBoundingClientRect().width || 0) < 40) return;
    zoomViewer(t.currentSrc || t.src, t.alt);
  });
  // Full-screen picture with pinch to zoom, drag to look around and double-tap to zoom in or out (owner, Nov 13, 2026:
  // "zooming in to any T-shirt model on android is not working"). The app's page can't be pinch-zoomed (viewport
  // user-scalable=no, which Android's web view obeys and iPhone's ignores), so the picture zooms itself, the same on both.
  function zoomViewer(src, alt) {
    var box = el("div", "hy-zoom"); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", alt || "Picture");
    var pic = el("img", "hy-zoom-img"); pic.src = src; pic.alt = alt || ""; box.appendChild(pic);
    var x = button("\u00d7", "hy-zoom-close", close); x.setAttribute("aria-label", "Close"); box.appendChild(x);
    box.appendChild(el("p", "hy-zoom-hint", "Pinch or double-tap to zoom"));
    document.body.appendChild(box);
    var scale = 1, tx = 0, ty = 0, start = null, lastTap = 0;
    function clamp() {
      if (scale <= 1) { scale = 1; tx = 0; ty = 0; return; }
      var w = pic.offsetWidth, h = pic.offsetHeight;
      var mx = Math.max(0, (w * scale - box.clientWidth) / 2), my = Math.max(0, (h * scale - box.clientHeight) / 2);
      tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty));
    }
    function apply() { pic.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + scale + ")"; box.classList.toggle("is-zoomed", scale > 1); }
    function dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    box.addEventListener("touchstart", function (e) {
      var t = e.touches;
      if (t.length === 2) start = { d: dist(t), scale: scale, tx: tx, ty: ty, mx: (t[0].clientX + t[1].clientX) / 2, my: (t[0].clientY + t[1].clientY) / 2 };
      else if (t.length === 1) {
        var now = Date.now();
        if (now - lastTap < 300 && e.target === pic) { e.preventDefault(); scale = scale > 1 ? 1 : 2.5; tx = 0; ty = 0; clamp(); pic.style.transition = "transform .2s"; apply(); lastTap = 0; return; }
        lastTap = now; start = { x: t[0].clientX, y: t[0].clientY, tx: tx, ty: ty };
      }
      pic.style.transition = "none";
    }, { passive: false });
    box.addEventListener("touchmove", function (e) {
      var t = e.touches; if (!start) return; e.preventDefault();
      if (t.length === 2 && start.d) {
        var cx = box.clientWidth / 2, cy = box.clientHeight / 2;
        var ns = Math.max(1, Math.min(5, start.scale * dist(t) / start.d)), k = ns / start.scale;
        var mx = (t[0].clientX + t[1].clientX) / 2, my = (t[0].clientY + t[1].clientY) / 2;
        scale = ns; tx = (start.mx - cx) * (1 - k) + start.tx * k + (mx - start.mx); ty = (start.my - cy) * (1 - k) + start.ty * k + (my - start.my);
      } else if (t.length === 1 && start.x != null && scale > 1) { tx = start.tx + t[0].clientX - start.x; ty = start.ty + t[0].clientY - start.y; }
      clamp(); apply();
    }, { passive: false });
    box.addEventListener("touchend", function (e) { if (!e.touches.length) start = null; else if (e.touches.length === 1) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, tx: tx, ty: ty }; });
    // A tap on the dark area (not the picture) closes it while not zoomed in.
    box.addEventListener("click", function (e) { if (e.target === box && scale === 1) close(); });
    function close() { if (box.parentNode) box.parentNode.removeChild(box); document.removeEventListener("backbutton", close); }
    document.addEventListener("backbutton", close);
  }
  function productPage(s, p) {
    var bar = el("div", "hy-bar");
    var back = el("button", "hy-icon-btn"); back.type = "button"; back.setAttribute("aria-label", "Back to the shop"); back.appendChild(icon("back"));
    back.addEventListener("click", function () { show("shop"); });
    bar.appendChild(back); bar.appendChild(el("strong", null, p.title)); s.appendChild(bar);
    var img = el("img", "hy-hero-img hy-zoomable"); img.src = p.image; img.alt = p.title + " shirt"; s.appendChild(img);
    img.addEventListener("click", function () { zoomViewer(img.currentSrc || img.src, img.alt); });
    // Owner, Nov 14, 2026 (same day as the website, NinoSite #146): picking a color meant scrolling down to the dots and
    // back up to see the shirt in it. The color dots now also sit right under the photo, in one swipeable row; both rows
    // draw from the same choice, so they stay in step with the photo and the cart.
    var photoDots = el("div", "hy-photo-dots"); photoDots.hidden = true; s.appendChild(photoDots);
    var body = el("div", "hy-pad");
    if (p.early) body.appendChild(el("p", "hy-badge", "App first: on the website in 24 hours"));
    var top = el("div", "hy-plan-top"); top.appendChild(el("h2", null, p.title));
    var price = el("strong", "hy-price", "From " + money(p.price_cents)); top.appendChild(price);
    body.appendChild(top);
    if (p.description) body.appendChild(el("p", null, p.description));
    var pick = el("div", "hy-pick"); body.appendChild(pick);
    if (data.shop_note) body.appendChild(el("p", "hy-muted", data.shop_note));
    s.appendChild(body);
    // If the shop can't be reached, the website's own picker still works inside the app.
    function fallback() {
      while (pick.firstChild) pick.removeChild(pick.firstChild);
      pick.appendChild(el("p", "hy-muted", "The shop's choices couldn't load here. You can still pick on Nino's website, inside the app."));
      pick.appendChild(button("Choose on the website", "hy-btn hy-btn-big", function () { openWeb(p.buy_url); }));
    }
    if (!p.id || !data.fans_api) { fallback(); return; }
    pick.appendChild(inlineLoader());
    loadDesign(p.id).then(function (d) { if (pick.parentNode && document.body.contains(pick)) drawPick(d); }).catch(function () { if (document.body.contains(pick)) fallback(); });

    function drawPick(d) {
      var st = picks[p.id] || (picks[p.id] = { type: d.options[0].type, color: null, size: null, qty: 1 });
      var note = "";
      function render() {
        while (pick.firstChild) pick.removeChild(pick.firstChild);
        var option = d.options.filter(function (o) { return o.type === st.type; })[0] || d.options[0];
        st.type = option.type;
        // Owner, Nov 29, 2026: shirts opened in the first color on the list (usually Maroon) instead of the color the
        // model wears. Like the website, a shirt now opens on its model photo with no color picked until one is tapped.
        // Other products have no model photo, so they still start on their first color (e.g. black mugs first).
        var modelFirst = option.type === "tshirt" && option.colors.length > 1 && !!p.image;
        if (!option.colors.some(function (c) { return c.name === st.color; })) st.color = option.colors.length && !modelFirst ? option.colors[0].name : "";
        var noColor = option.colors.length > 1 && !st.color;
        var inColor = option.variants.filter(function (v) { return !option.colors.length || noColor || v.color === st.color; });
        var sizes = option.sizes.filter(function (z) { return inColor.some(function (v) { return v.size === z; }); });
        if (sizes.indexOf(st.size) < 0) st.size = sizes.length === 1 ? sizes[0] : null;
        var variant = inColor.filter(function (v) { return !sizes.length || v.size === st.size; })[0] || null;
        if ((sizes.length && !st.size) || noColor) variant = null;
        var shown = noColor ? p.image : (variant && variant.image) || (option.colors.filter(function (c) { return c.name === st.color; })[0] || {}).image || option.image || p.image;
        if (shown && img.getAttribute("src") !== shown) img.src = shown;
        // Shirt photos fill the frame; every other product is shown whole. A sticker's picture is its artwork cut to the
        // edge and often not square (owner, Nov 10, 2026: "stickers are too big and can't be seen fully"), so it gets room.
        img.classList.toggle("is-whole", option.type !== "tshirt"); img.classList.toggle("is-sticker", option.type === "sticker");
        img.alt = p.title + " " + option.label.toLowerCase() + (st.color ? ", " + st.color : "");
        price.textContent = variant ? money(variant.price_cents) : "From " + money(option.from_cents);

        if (d.options.length > 1) {
          pick.appendChild(el("h3", "hy-label", "Product"));
          var types = el("div", "hy-chips hy-chips-wrap"); types.setAttribute("role", "group"); types.setAttribute("aria-label", "Choose a product");
          d.options.forEach(function (o) {
            var b = button(o.label, "hy-chip", function () { st.type = o.type; st.color = null; st.size = null; note = ""; render(); });
            b.setAttribute("aria-pressed", String(o.type === option.type)); types.appendChild(b);
          });
          pick.appendChild(types);
        }
        while (photoDots.firstChild) photoDots.removeChild(photoDots.firstChild);
        photoDots.hidden = option.colors.length < 2;
        if (!photoDots.hidden) {
          var pl = el("p", "hy-photo-dots-label", noColor ? "Tap a color to see it" : "Color: "); if (!noColor) pl.appendChild(el("span", "hy-label-value", st.color)); photoDots.appendChild(pl);
          var prow = el("div", "hy-photo-dots-row"); prow.setAttribute("role", "group"); prow.setAttribute("aria-label", "Choose a color");
          var pressed = null;
          option.colors.forEach(function (c) {
            var hex = /^#[0-9a-f]{6}$/i.test(c.hex || "");
            var b = el("button", hex ? "hy-swatch" : "hy-chip"); b.type = "button";
            if (hex) b.style.background = c.hex; else b.textContent = c.name;
            b.setAttribute("aria-label", c.name); b.setAttribute("aria-pressed", String(c.name === st.color)); b.title = c.name;
            if (c.name === st.color) pressed = b;
            b.addEventListener("click", function () { st.color = c.name; note = ""; render(); });
            prow.appendChild(b);
          });
          photoDots.appendChild(prow);
          if (pressed) prow.scrollLeft = Math.max(0, pressed.offsetLeft - prow.clientWidth / 2 + pressed.offsetWidth / 2);
        }
        // Owner, Nov 29, 2026: the color dots under the photo replaced the ones that sat here (the website's phone view
        // made the same switch), so color is chosen only above. One color (a sticker's white backing) shows no dots at all.
        if (option.sizes.length > 1) {
          pick.appendChild(el("h3", "hy-label", "Size"));
          var sz = el("div", "hy-chips hy-chips-wrap"); sz.setAttribute("role", "group"); sz.setAttribute("aria-label", "Choose a size");
          option.sizes.forEach(function (z) {
            var b = button(z, "hy-chip", function () { st.size = z; note = ""; render(); });
            b.setAttribute("aria-pressed", String(z === st.size)); b.disabled = sizes.indexOf(z) < 0; sz.appendChild(b);
          });
          pick.appendChild(sz);
        }
        pick.appendChild(el("h3", "hy-label", "Quantity"));
        pick.appendChild(stepper(st.qty, MAX_EACH, function (n) { st.qty = n; }));
        var msg = el("p", "hy-status", note); msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
        var add = button(d.available === false ? "Shop is updating" : "Add to cart", "hy-btn hy-btn-big", function () {
          if (!variant) { msg.textContent = noColor ? "Choose a color first." : "Choose a size first."; msg.className = "hy-status is-error"; return; }
          var items = cartItems();
          var line = items.filter(function (i) { return i.variant_id === variant.id; })[0];
          if (!line && items.length >= MAX_LINES) { msg.textContent = "Your cart is full. Check out, then add more."; msg.className = "hy-status is-error"; return; }
          if (cartUnits(items) + st.qty > MAX_UNITS || (line && line.quantity + st.qty > MAX_EACH)) { msg.textContent = "That's more than one order can hold (" + MAX_EACH + " of one item, " + MAX_UNITS + " in all)."; msg.className = "hy-status is-error"; return; }
          if (line) line.quantity += st.qty;
          else items.push({ product_id: variant.product_id, variant_id: variant.id, quantity: st.qty, title: d.title, label: option.label, color: variant.color || "", size: variant.size || "", price_cents: variant.price_cents, image: shown || "", slug: p.slug, type: option.type });
          saveCart(items); thanks = null;
          note = "Added to your cart."; st.qty = 1; render();
        });
        add.disabled = d.available === false;
        pick.appendChild(add); pick.appendChild(msg);
        if (cartUnits()) pick.appendChild(button("View cart (" + cartUnits() + ")", "hy-btn hy-btn-ghost hy-btn-big", function () { show("cart"); }));
      }
      render();
    }
  }
  var SHOP = {
    shop: function (s, opts) {
      if (opts.product) {
        var p = data.products.filter(function (x) { return x.slug === opts.product; })[0];
        if (p) { productPage(s, p); return; }
      }
      s.appendChild(header());
      var hero = el("div", "hy-hero");
      var h = data.hero || {};
      if (h.eyebrow) hero.appendChild(el("p", "hy-eyebrow", h.eyebrow));
      var big = el("h2", "hy-display"); big.appendChild(document.createTextNode(h.line1 || "")); big.appendChild(el("br"));
      big.appendChild(el("span", "hy-hot", h.line2 || "")); hero.appendChild(big);
      if (h.text) hero.appendChild(el("p", "hy-lead", h.text));
      var seasonalTitle = seasonalFeatureTitle().toLowerCase();
      var feat = (seasonalTitle && data.products.filter(function (p) { return String(p.title).toLowerCase() === seasonalTitle; })[0]) || data.products.filter(function (p) { return p.featured; })[0] || data.products[0];
      if (feat && !query && filter === "all") {
        var card = el("button", "hy-feature"); card.type = "button";
        var fi = el("img"); fi.src = feat.image; fi.alt = ""; card.appendChild(fi);
        var ft = el("span", "hy-feature-text"); ft.appendChild(el("span", "hy-eyebrow", "Featured design"));
        ft.appendChild(el("strong", "hy-display-sm", feat.title)); ft.appendChild(el("span", "hy-hot-text", "From " + money(feat.price_cents)));
        ft.appendChild(el("span", "hy-btn hy-btn-small", "View Now")); card.appendChild(ft);
        card.addEventListener("click", function () { show("shop", { product: feat.slug }); });
        hero.appendChild(card);
      }
      s.appendChild(hero);
      var label = el("label", "hy-sr", "Search designs"); label.setAttribute("for", "hy-q");
      var q = el("input", "hy-search"); q.id = "hy-q"; q.type = "search"; q.placeholder = "Find your design"; q.value = query;
      var sb = el("div", "hy-searchbox"); sb.appendChild(label); sb.appendChild(q); s.appendChild(sb);
      var chips = el("div", "hy-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Collections");
      [{ id: "all", name: "All" }].concat(data.collections).forEach(function (c) {
        var b = button(c.name, "hy-chip", function () { filter = c.id; show("shop", { keep: true }); });
        b.setAttribute("aria-pressed", String(filter === c.id)); chips.appendChild(b);
      });
      s.appendChild(chips);
      var grid = el("div", "hy-grid"); var empty = el("p", "hy-muted hy-pad", "No designs match that search.");
      function fill() {
        while (grid.firstChild) grid.removeChild(grid.firstChild);
        var words = query.toLowerCase().split(/\s+/).filter(Boolean);
        var list = data.products.filter(function (p) {
          if (filter !== "all" && p.collections.indexOf(filter) < 0) return false;
          var hay = (p.title + " " + p.category + " " + p.description).toLowerCase();
          return words.every(function (w) { return hay.indexOf(w) >= 0; });
        });
        list.slice(0, 120).forEach(function (p) { grid.appendChild(productCard(p)); });
        empty.hidden = list.length > 0;
      }
      q.addEventListener("input", function () { query = q.value; fill(); });
      fill(); s.appendChild(grid); s.appendChild(empty);
    },
    work: function (s, opts) {
      var pieces = data.work || [];
      if (opts && opts.piece != null && pieces[opts.piece]) {
        var w = pieces[opts.piece];
        var bar = el("div", "hy-bar");
        var back = el("button", "hy-icon-btn"); back.type = "button"; back.setAttribute("aria-label", "Back to Work"); back.appendChild(icon("back"));
        back.addEventListener("click", function () { show("work"); });
        bar.appendChild(back); bar.appendChild(el("strong", null, w.title)); s.appendChild(bar);
        var big = el("img", "hy-hero-img hy-work-full hy-zoomable"); big.src = w.full || w.image; big.alt = w.title; s.appendChild(big);
        big.addEventListener("click", function () { zoomViewer(big.currentSrc || big.src, big.alt); });
        var about = el("div", "hy-pad"); about.appendChild(el("p", "hy-eyebrow", w.category || "")); about.appendChild(el("h2", null, w.title));
        var ask = button("Start a project like this", "hy-btn"); ask.addEventListener("click", function () { openWeb(data.links.services); });
        about.appendChild(ask); s.appendChild(about);
        return;
      }
      s.appendChild(header("Work", "Nino's design and branding"));
      if (pieces.length) {
        var grid = el("div", "hy-grid");
        pieces.forEach(function (w, i) {
          var b = el("button", "hy-tile"); b.type = "button"; b.setAttribute("aria-label", w.title + ", " + (w.category || ""));
          var img = el("img"); img.src = w.image; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; b.appendChild(img);
          b.appendChild(el("strong", null, w.title)); b.appendChild(el("span", "hy-muted", w.category || ""));
          b.addEventListener("click", function () { show("work", { piece: i }); });
          grid.appendChild(b);
        });
        s.appendChild(grid);
      }
      [["Selected work", "Logos, branding, illustration and menus Nino has made", data.links.work],
       ["Design services", "A logo, flyer, menu redesign or social graphics pack", data.links.services]].forEach(function (c) {
        var b = el("button", "hy-list-item"); b.type = "button";
        b.appendChild(el("strong", null, c[0])); b.appendChild(el("span", "hy-muted", c[1]));
        b.addEventListener("click", function () { openWeb(c[2]); }); s.appendChild(b);
      });
    },
    rewards: function (s) {
      s.appendChild(header("Rewards", "Free stuff for shirts bought in the app"));
      var r = data.rewards || {};
      var steps = r.steps || [];
      var cycle = steps.length ? steps[steps.length - 1].at : 6;
      var card = el("div", "hy-member");
      card.appendChild(el("p", "hy-eyebrow", "Nino member"));
      var count = el("h2", null, "0 of " + cycle + " shirts");
      card.appendChild(count);
      var bar = el("div", "hy-ladder"); var fill = el("span", "hy-ladder-fill"); bar.appendChild(fill);
      bar.setAttribute("aria-hidden", "true");
      steps.forEach(function (st) { var m = el("span", "hy-ladder-mark", String(st.at)); m.style.left = (100 * st.at / cycle) + "%"; bar.appendChild(m); });
      card.appendChild(bar);
      var next = el("p", null, r.note || ""); card.appendChild(next);
      s.appendChild(card);
      var list = el("div", "hy-list");
      var rows = steps.map(function (st) {
        var item = el("div", "hy-list-item hy-step-reward");
        item.appendChild(el("strong", null, st.title)); item.appendChild(el("span", "hy-muted", st.text));
        list.appendChild(item); return item;
      });
      s.appendChild(list);
      var history = el("div", "hy-card"); history.hidden = true; s.appendChild(history);
      var early = el("div", "hy-card"); early.appendChild(el("strong", null, "24-hour early access")); early.appendChild(el("p", "hy-muted", r.early || "")); s.appendChild(early);
      s.appendChild(pushCard("New drop alerts", "Get a notification when Nino releases a new design."));
      function draw(c) {
        var pos = Number(c.position) || 0;
        count.textContent = pos + " of " + cycle + " shirts";
        fill.style.width = Math.min(100, 100 * pos / cycle) + "%";
        if (c.next) next.textContent = c.next.remaining + (c.next.remaining === 1 ? " more shirt" : " more shirts") + " to your free " + (c.next.tier === "canvas" ? "canvas print" : "hoodie") + ". " + (r.note || "");
        steps.forEach(function (st, i) { rows[i].classList.toggle("is-done", pos >= st.at); });
        while (history.firstChild) history.removeChild(history.firstChild);
        var got = c.rewards || [];
        history.hidden = !got.length;
        if (got.length) {
          history.appendChild(el("strong", null, "Your rewards"));
          got.forEach(function (g) {
            history.appendChild(el("p", "hy-muted", (g.tier === "canvas" ? "Free canvas print" : "Free hoodie") + ": " + (g.status === "sent" ? "on its way to you" : "ships after the order that earned it")));
          });
        }
      }
      var cached = t.store.get("card");
      if (cached && cached.next) draw(cached);
      var spin = cached ? null : inlineLoader();
      if (spin) card.appendChild(spin);
      if (data.fans_api) fans("/api/app/card?member=" + encodeURIComponent(t.memberKey())).then(function (c) { if (c._ok && c.next) { t.store.set("card", c); if (current === "rewards") draw(c); } }).catch(function () {})
        .then(function () { if (spin && spin.parentNode) spin.parentNode.removeChild(spin); });
    },
    ideas: function (s) {
      var info = data.ideas || {};
      s.appendChild(header(info.title || "Ideas board", "What should Nino draw next?"));
      var form = el("form", "hy-card hy-form"); form.noValidate = true;
      form.appendChild(el("p", null, info.text || ""));
      var l1 = el("label", null, "Your idea"); l1.setAttribute("for", "hy-idea"); form.appendChild(l1);
      var box = el("textarea", "hy-textarea"); box.id = "hy-idea"; box.maxLength = 280; box.rows = 3; box.placeholder = "A skeleton surfing past the Golden Gate…"; form.appendChild(box);
      var l2 = el("label", null, "Your first name (optional)"); l2.setAttribute("for", "hy-idea-name"); form.appendChild(l2);
      var nm = el("input"); nm.id = "hy-idea-name"; nm.type = "text"; nm.maxLength = 30; nm.autocomplete = "given-name"; form.appendChild(nm);
      var send = button("Send to Nino", "hy-btn hy-btn-big"); send.type = "submit"; form.appendChild(send);
      var msg = el("p", "hy-status"); msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite"); form.appendChild(msg);
      s.appendChild(form);
      var pending = el("div", "hy-card"); pending.hidden = true; s.appendChild(pending);
      s.appendChild(el("h3", "hy-label", "Fan favorites"));
      var list = el("div", "hy-list"); s.appendChild(list);
      var empty = el("p", "hy-muted hy-pad", "No ideas on the board yet. Be the first!"); s.appendChild(empty);
      // App Store guideline 1.2 (user posts): every idea can be reported (it leaves the board at once and Nino decides)
      // and a fan can hide one person's ideas on this device. Ideas are also held for Nino's OK before they show.
      var HIDDEN_KEY = "nino-hidden-authors";
      function hiddenAuthors() { try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]"); } catch (e) { return []; } }
      function hideAuthor(tag) { try { var h = hiddenAuthors(); if (h.indexOf(tag) < 0) h.push(tag); localStorage.setItem(HIDDEN_KEY, JSON.stringify(h.slice(-200))); } catch (e) {} }
      var lastBoard = null;
      function drawIdeas(b) {
        lastBoard = b;
        while (list.firstChild) list.removeChild(list.firstChild);
        var hidden = hiddenAuthors();
        b = { ideas: (b.ideas || []).filter(function (i) { return !i.author || hidden.indexOf(i.author) < 0; }), pending: b.pending };
        (b.ideas || []).forEach(function (idea) {
          var item = el("div", "hy-idea");
          var txt = el("div", "hy-idea-text"); txt.appendChild(el("p", null, idea.text)); if (idea.name) txt.appendChild(el("span", "hy-muted", idea.name));
          var acts = el("div", "hy-idea-actions");
          var rep = el("button", "hy-linkbtn", "Report"); rep.type = "button"; rep.setAttribute("aria-label", "Report this idea");
          rep.addEventListener("click", function () {
            if (!window.confirm("Report this idea? It comes off the board right away and Nino reviews it.")) return;
            rep.disabled = true;
            fans("/api/ideas/report", { member: t.memberKey(), id: idea.id }).then(function (r) {
              if (r._ok) { msg.textContent = "Thanks. That idea is off the board while Nino reviews it."; msg.className = "hy-status"; loadIdeas(); }
              else { rep.disabled = false; }
            }).catch(function () { rep.disabled = false; });
          });
          acts.appendChild(rep);
          if (idea.author) {
            var hide = el("button", "hy-linkbtn", "Hide this person"); hide.type = "button"; hide.setAttribute("aria-label", "Hide ideas from this person");
            hide.addEventListener("click", function () {
              if (!window.confirm("Hide all ideas from this person on this phone?")) return;
              hideAuthor(idea.author); if (lastBoard) drawIdeas(lastBoard);
            });
            acts.appendChild(hide);
          }
          txt.appendChild(acts);
          var v = el("button", "hy-vote"); v.type = "button"; v.setAttribute("aria-pressed", String(Boolean(idea.voted)));
          v.setAttribute("aria-label", "Vote for this idea, " + (idea.votes || 0) + " votes");
          v.appendChild(icon("up", 18)); var n = el("span", null, String(idea.votes || 0)); v.appendChild(n);
          v.addEventListener("click", function () {
            v.disabled = true;
            fans("/api/ideas/vote", { member: t.memberKey(), id: idea.id }).then(function (r) {
              if (r._ok) { v.setAttribute("aria-pressed", String(r.voted)); n.textContent = String(r.votes); v.setAttribute("aria-label", "Vote for this idea, " + r.votes + " votes"); }
            }).catch(function () {}).then(function () { v.disabled = false; });
          });
          item.appendChild(txt); item.appendChild(v); list.appendChild(item);
        });
        empty.hidden = (b.ideas || []).length > 0;
        // Undo for "Hide this person" (owner, Nov 10, 2026: he hid himself while recording and every idea after
        // disappeared). Shown only while someone is hidden on this phone.
        if (hidden.length) {
          var undo = el("button", "hy-linkbtn hy-pad", "Show hidden people (" + hidden.length + ")"); undo.type = "button";
          undo.addEventListener("click", function () { try { localStorage.removeItem(HIDDEN_KEY); } catch (e) {} if (lastBoard) drawIdeas(lastBoard); });
          list.appendChild(undo);
        }
        while (pending.firstChild) pending.removeChild(pending.firstChild);
        pending.hidden = !(b.pending || []).length;
        if (!pending.hidden) {
          pending.appendChild(el("strong", null, "Waiting for Nino's OK"));
          b.pending.forEach(function (p) { pending.appendChild(el("p", "hy-muted", "“" + p.text + "”")); });
        }
      }
      function loadIdeas() {
        var spin = list.firstChild ? null : inlineLoader();
        if (spin) { empty.hidden = true; list.appendChild(spin); }
        return fans("/api/ideas?member=" + encodeURIComponent(t.memberKey())).then(function (b) { if (b._ok) drawIdeas(b); })
          .catch(function () { if (spin && spin.parentNode) spin.parentNode.removeChild(spin); empty.hidden = false; empty.textContent = "You need a connection to see the ideas board."; });
      }
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var text = box.value.trim();
        if (text.length < 8) { msg.textContent = "Tell Nino a little more about your idea."; msg.className = "hy-status is-error"; return; }
        send.disabled = true; msg.textContent = "Sending…"; msg.className = "hy-status";
        fans("/api/ideas", { member: t.memberKey(), text: text, name: nm.value.trim() }).then(function (r) {
          if (r._ok) { box.value = ""; msg.textContent = "Thanks! Nino reads every idea. It shows on the board once he OKs it."; loadIdeas(); }
          else { msg.textContent = r.message || "That didn't send. Please try again."; msg.className = "hy-status is-error"; }
        }).catch(function () { msg.textContent = "You need a connection to send an idea."; msg.className = "hy-status is-error"; })
          .then(function () { send.disabled = false; });
      });
      loadIdeas();
    },
    cart: function (s) {
      var items = cartItems();
      if (thanks) {
        s.appendChild(header("Thank you", "Your order is in"));
        var done = el("div", "hy-card");
        done.appendChild(el("p", null, "Your payment went through. A confirmation email with your order details is on its way."));
        if (data.shop_note) done.appendChild(el("p", "hy-muted", data.shop_note));
        done.appendChild(button("Keep shopping", "hy-btn hy-btn-big", function () { thanks = null; show("shop"); }));
        s.appendChild(done);
        return;
      }
      s.appendChild(header("Cart", items.length ? cartUnits(items) + (cartUnits(items) === 1 ? " item" : " items") : "Nothing here yet"));
      if (!items.length) {
        var none = el("div", "hy-card");
        none.appendChild(el("p", null, "Your cart is empty. Pick a design, then the product, color and size."));
        none.appendChild(button("Browse the shop", "hy-btn hy-btn-big", function () { show("shop"); }));
        none.appendChild(button("Sizing, delivery and order help", "hy-link", function () { openWeb(data.links.help); }));
        s.appendChild(none);
        return;
      }
      var list = el("div", "hy-cart");
      items.forEach(function (i) {
        var row = el("div", "hy-cart-line");
        var pic = el("img", i.type === "sticker" ? "is-whole is-sticker" : i.type && i.type !== "tshirt" ? "is-whole" : null); pic.src = i.image || ""; pic.alt = ""; pic.loading = "lazy"; row.appendChild(pic);
        var info = el("div", "hy-cart-info");
        info.appendChild(el("strong", null, i.title));
        info.appendChild(el("span", "hy-muted", [i.label, [i.color, i.size].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")));
        info.appendChild(el("span", "hy-price", money(i.price_cents) + " each"));
        var tools = el("div", "hy-cart-tools");
        tools.appendChild(stepper(i.quantity, Math.min(MAX_EACH, i.quantity + MAX_UNITS - cartUnits(items)), function (n) {
          var all = cartItems(); all.forEach(function (x) { if (x.variant_id === i.variant_id) x.quantity = n; }); saveCart(all); show("cart", { keep: true });
        }));
        var rm = button("Remove", "hy-linkbtn", function () { saveCart(cartItems().filter(function (x) { return x.variant_id !== i.variant_id; })); show("cart", { keep: true }); });
        rm.setAttribute("aria-label", "Remove " + i.title + " " + i.label);
        tools.appendChild(rm); info.appendChild(tools);
        row.appendChild(info); list.appendChild(row);
      });
      s.appendChild(list);

      var sum = el("div", "hy-card hy-sum");
      function line(label, value, cls) { var r = el("div", "hy-sum-row" + (cls ? " " + cls : "")); r.appendChild(el("span", null, label)); r.appendChild(el("strong", null, value)); sum.appendChild(r); }
      var subtotal = cartTotal(items);
      line("Items", money(subtotal));
      var rate = quote && rateId ? quote.rates.filter(function (r) { return r.id === rateId; })[0] : null;
      if (step === "rates" && rate) { line("Delivery", money(rate.amount)); line("Total before tax", money(subtotal + rate.amount), "hy-sum-total"); }
      if (data.shop_note) sum.appendChild(el("p", "hy-muted", data.shop_note));
      var msg = el("p", "hy-status" + (cartNote && /^!/.test(cartNote) ? " is-error" : ""), cartNote.replace(/^!/, "")); msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
      function say(text, bad) { cartNote = (bad ? "!" : "") + text; msg.textContent = text; msg.className = "hy-status" + (bad ? " is-error" : ""); }
      s.appendChild(sum);

      if (step === "cart") {
        sum.appendChild(button("Checkout", "hy-btn hy-btn-big", function () { step = "address"; cartNote = ""; show("cart", { keep: true }); var f = document.getElementById("hy-address"); if (f && f.scrollIntoView) f.scrollIntoView({ block: "start" }); }));
        sum.appendChild(msg);
        sum.appendChild(button("Keep shopping", "hy-link", function () { show("shop"); }));
        return;
      }

      // ---- delivery address, then the shop's delivery prices for it ----
      if (!addr) addr = t.store.get("nino-address") || { name: "", address1: "", address2: "", city: "", state_code: "", zip: "", country_code: "US" };
      var form = el("form", "hy-card hy-form"); form.id = "hy-address"; form.noValidate = true;
      form.appendChild(el("h3", "hy-label hy-label-in", "Delivery address"));
      function field(key, label, auto, extra) {
        var l = el("label", null, label); l.setAttribute("for", "hy-a-" + key); form.appendChild(l);
        var i = el("input"); i.id = "hy-a-" + key; i.type = "text"; i.maxLength = 150; i.value = addr[key] || ""; i.setAttribute("autocomplete", "shipping " + auto);
        for (var k in extra || {}) i.setAttribute(k, extra[k]);
        i.addEventListener("input", function () { addr[key] = i.value; if (quote) { quote = null; rateId = null; attempt = null; step = "address"; } });
        form.appendChild(i); return i;
      }
      field("name", "Full name", "name");
      field("address1", "Street address", "address-line1");
      field("address2", "Apartment or suite (optional)", "address-line2");
      field("city", "City", "address-level2");
      field("state_code", "State or province", "address-level1", { autocapitalize: "characters", placeholder: "CA" });
      field("zip", "ZIP or postal code", "postal-code");
      var cl = el("label", null, "Country"); cl.setAttribute("for", "hy-a-country"); form.appendChild(cl);
      var sel = el("select"); sel.id = "hy-a-country"; sel.setAttribute("autocomplete", "shipping country");
      function fillCountries(codes) {
        while (sel.firstChild) sel.removeChild(sel.firstChild);
        var names = null; try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) {}
        codes.map(function (c) { var n = c; try { n = (names && names.of(c)) || c; } catch (e) {} return { code: c, name: n }; })
          .sort(function (a, b) { return a.code === "US" ? -1 : b.code === "US" ? 1 : a.name.localeCompare(b.name); })
          .forEach(function (c) { var o = el("option", null, c.name); o.value = c.code; sel.appendChild(o); });
        sel.value = codes.indexOf(addr.country_code) >= 0 ? addr.country_code : codes[0]; addr.country_code = sel.value;
      }
      fillCountries(countries || ["US"]);
      if (!countries) fetch(data.fans_api + "/api/commerce-config").then(function (r) { return r.json(); }).then(function (c) {
        if (c && Array.isArray(c.shipping_countries) && c.shipping_countries.length) { countries = c.shipping_countries; if (document.body.contains(sel)) fillCountries(countries); }
      }).catch(function () {});
      sel.addEventListener("change", function () { addr.country_code = sel.value; if (quote) { quote = null; rateId = null; attempt = null; step = "address"; show("cart", { keep: true }); } });
      form.appendChild(sel);
      var get = button(step === "rates" ? "Update delivery prices" : "See delivery prices", step === "rates" ? "hy-btn hy-btn-ghost hy-btn-big" : "hy-btn hy-btn-big"); get.type = "submit";
      form.appendChild(get);
      if (step !== "rates") form.appendChild(msg);
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var a = {}; ["name", "address1", "address2", "city", "state_code", "zip", "country_code"].forEach(function (k) { a[k] = String(addr[k] || "").trim(); });
        a.state_code = a.state_code.toUpperCase();
        if (!a.name || !a.address1 || !a.city || !a.zip) { say("Fill in your name, street address, city and ZIP or postal code.", true); return; }
        if (a.country_code === "US" && !/^[A-Z]{2}$/.test(a.state_code)) { say("Use the two-letter state, like CA or NY.", true); return; }
        if ((a.country_code === "CA" || a.country_code === "AU") && !a.state_code) { say("Add the state or province.", true); return; }
        addr = a; t.store.set("nino-address", a);
        get.disabled = true; say("Getting delivery prices…");
        fans("/api/shipping-quotes", { items: cartPayload(cartItems()), recipient: a }).then(function (r) {
          if (r._ok && r.quote_id && Array.isArray(r.rates) && r.rates.length) {
            quote = r; rateId = r.rates.slice().sort(function (x, y) { return x.amount - y.amount; })[0].id; attempt = null; step = "rates"; cartNote = "";
            show("cart", { keep: true });
            var box = document.getElementById("hy-rates"); if (box && box.scrollIntoView) box.scrollIntoView({ block: "start" });
          } else { get.disabled = false; say(r.message || "Delivery prices couldn't be worked out for that address. Check it and try again.", true); }
        }).catch(function () { get.disabled = false; say("You need a connection to get delivery prices.", true); });
      });
      s.appendChild(form);
      if (step !== "rates" || !quote) return;

      var pay = el("div", "hy-card"); pay.id = "hy-rates";
      pay.appendChild(el("h3", "hy-label hy-label-in", "Delivery"));
      var opts = el("div", "hy-list hy-list-in"); opts.setAttribute("role", "radiogroup"); opts.setAttribute("aria-label", "Delivery");
      quote.rates.forEach(function (r) {
        var b = el("button", "hy-list-item hy-rate"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(r.id === rateId));
        b.appendChild(el("strong", null, r.name)); b.appendChild(el("span", "hy-price", money(r.amount)));
        b.addEventListener("click", function () { rateId = r.id; attempt = null; show("cart", { keep: true }); });
        opts.appendChild(b);
      });
      pay.appendChild(opts);
      pay.appendChild(el("p", "hy-muted", "Sales tax, where it applies, is added on the payment page. Payment is on Stripe's secure page, opened inside the app."));
      var go = button("Continue to payment", "hy-btn hy-btn-big", function () {
        var list = cartPayload(cartItems());
        var sig = JSON.stringify([list, quote.quote_id, rateId]);
        // The same cart, address and delivery choice reopen the same payment page instead of starting a second order.
        if (!attempt || attempt.sig !== sig) attempt = { sig: sig, id: (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(36).slice(2) + "-nino-app").replace(/[^A-Za-z0-9_-]/g, "") };
        go.disabled = true; say("Opening the payment page…");
        fans("/api/checkout", { items: list, request_id: attempt.id, shipping_quote_id: quote.quote_id, shipping_rate_id: rateId, app_member: t.memberKey() }).then(function (r) {
          go.disabled = false;
          if (r._ok && /^https:\/\/checkout\.stripe\.com\//.test(r.checkout_url || "")) {
            t.store.set("nino-order", { id: r.order_id, token: r.receipt_token, at: Date.now() });
            say("Finish on the payment page. Your cart stays here until the payment goes through.");
            openWeb(r.checkout_url);
          } else if (r.error === "shipping_quote_expired" || r.error === "checkout_expired") { quote = null; rateId = null; attempt = null; step = "address"; cartNote = "!Delivery prices are only held for 15 minutes. Tap See delivery prices again."; show("cart", { keep: true }); }
          else say(r.message || "Payment couldn't be started. Please try again in a moment.", true);
        }).catch(function () { go.disabled = false; say("You need a connection to check out.", true); });
      });
      pay.appendChild(go); pay.appendChild(msg);
      s.appendChild(pay);
    }
  };

  // After the payment page closes: ask the shop whether that order was paid. If so the cart empties and the Cart tab
  // says thank you; if not, nothing changes and the buyer can go on.
  var orderCheck = null;
  function checkOrder(tries) {
    var o = t.store.get("nino-order");
    if (!o || !/^ord_[a-f0-9]{24}$/.test(o.id || "") || !o.token || Date.now() - (o.at || 0) > 2 * 3600000) { if (o) t.store.set("nino-order", null); return; }
    clearTimeout(orderCheck);
    fans("/api/orders/" + o.id + "?token=" + encodeURIComponent(o.token)).then(function (r) {
      if (r._ok && r.payment_status === "paid") {
        t.store.set("nino-order", null); t.store.set(CART_KEY, []);
        quote = null; rateId = null; attempt = null; step = "cart"; cartNote = ""; thanks = { id: o.id };
        cartBadge(); if (current === "cart") show("cart"); else if (current === "rewards") show("rewards", { keep: true });
      } else if (tries > 0) orderCheck = setTimeout(function () { checkOrder(tries - 1); }, 2500);
    }).catch(function () { if (tries > 0) orderCheck = setTimeout(function () { checkOrder(tries - 1); }, 2500); });
  }
  function watchPayment() {
    if (!data || data.kind !== "shop") return;
    var C = window.Capacitor;
    var plugin = C && C.isNativePlatform && C.isNativePlatform() ? ((C.Plugins && C.Plugins.Browser) || (C.registerPlugin ? C.registerPlugin("Browser") : null)) : null;
    if (plugin && plugin.addListener) { try { plugin.addListener("browserFinished", function () { checkOrder(6); }); } catch (e) {} }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) checkOrder(3); });
    checkOrder(1);
  }

  function load() {
    return fetch(cfg.hybrid_url, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (c) {
      if (!c || !c.ok || !Array.isArray(c.tabs) || !c.tabs.length) throw new Error("content");
      t.store.set("hybrid", c);
      var first = !data; data = c;
      if (first) { build(); show(c.tabs[0]); } else if (current) show(current, { keep: true, product: currentOpts.product });
      t.status("");
      document.body.classList.add("hy-ready");
      hideLoader();
      matchIcon(c.app_icon);
    }).catch(function () {
      hideLoader();
      t.status(data ? "You're offline. Showing what we had last time." : "Couldn't load. Check your connection and try again.");
    });
  }

  // The app icon by date (owner, Dec 26, 2026: "It should not require any user to force update"). The live content
  // names today's icon (app_icon: a holiday's name, or "" for the regular one, booking-api/src/store-app/hybrid.js);
  // an iPhone build with the holiday icons built in (MMAppIcon, app-shell/patch-ios.mjs) switches to it while the app
  // is on screen. iOS then shows its own short note. Older builds and Android don't have the switch and keep their icon.
  var iconAsked = null;
  function iconPlugin() {
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
    if (C.Plugins && C.Plugins.MMAppIcon) return C.Plugins.MMAppIcon;
    return C.isPluginAvailable && C.isPluginAvailable("MMAppIcon") && C.registerPlugin ? C.registerPlugin("MMAppIcon") : null;
  }
  function matchIcon(name) {
    if (typeof name !== "string") return;
    var plugin = iconPlugin();
    if (!plugin) return;
    var want = /^[a-z0-9]{1,20}$/.test(name) ? "AppIcon-" + name : "";
    if (iconAsked === want) return;
    iconAsked = want;
    setTimeout(function () {
      if (document.hidden) { iconAsked = null; return; }
      plugin.get().then(function (now) {
        var have = (now && now.name) || "";
        var target = want && now && Array.isArray(now.available) && now.available.indexOf(want) >= 0 ? want : "";
        if (!now || !now.supported || have === target) return;
        return plugin.set(target ? { name: target } : {});
      }).catch(function () { iconAsked = null; });
    }, 1500);
  }

  // The loading screen: the app's own picture, spinning, until the first content is on screen.
  var loader = null, loaderAt = 0;
  // The loading picture: the app's own loading picture when it has one, else its logo, spinning (Menu-made's gear).
  // Its own picture is either already animated (shown as it is) or a still one the app turns slowly, once every
  // cfg.loader_spin seconds (Nino: his logo in its ring, owner Nov 11, 2026: "just make it rotate slowly").
  function loaderPicture(cls) {
    var own = /^https:\/\//.test(cfg.loader_url || ""), spin = own ? Number(cfg.loader_spin) || 0 : 0;
    if (!own && !/^https:\/\//.test(cfg.logo_url || "")) return null;
    var img = el("img", cls + (own ? (spin > 0 ? " is-slow" : " is-animated") : "")); img.src = own ? cfg.loader_url : cfg.logo_url; img.alt = "";
    if (spin > 0) img.style.animationDuration = spin + "s";
    return img;
  }
  function showLoader() {
    var img = loaderPicture("hy-loader-img");
    if (!img) return;
    loader = el("div", "hy-loader"); loader.setAttribute("role", "status"); loader.setAttribute("aria-label", "Loading");
    loader.appendChild(img); document.body.appendChild(loader); loaderAt = Date.now();
  }
  // A small loading picture inside a screen (ideas, rewards), removed by the caller.
  function inlineLoader() {
    var box = el("div", "hy-inline-loader"); box.setAttribute("role", "status"); box.setAttribute("aria-label", "Loading");
    var img = loaderPicture("hy-inline-loader-img"); if (img) box.appendChild(img); else box.appendChild(el("span", "hy-muted", "Loading…"));
    return box;
  }

  // The opening clip (owner, Nov 8: Nino's logo animation; Nov 10: his upright neon one), once per app start, no sound, with Skip. If it can't start
  // within a few seconds (no connection, the phone refuses autoplay) the app just goes on.
  function playIntro(done) {
    if (!/^https:\/\//.test(cfg.intro_url || "")) { done(); return; }
    var finished = false;
    var wrap = el("div", "hy-intro");
    var v = el("video", "hy-intro-video");
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = "auto";
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); v.setAttribute("aria-hidden", "true");
    // Android's web view draws a big grey play symbol on a video before its first frame (owner, Nov 13, 2026: it
    // flashed for a split second on every start). A see-through poster replaces that symbol, and the clip stays
    // invisible over the intro's dark background until it is actually playing.
    v.poster = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    v.style.opacity = "0";
    v.addEventListener("playing", function () { v.style.opacity = "1"; });
    v.src = cfg.intro_url;
    var skip = button("Skip", "hy-intro-skip", function () { end(); });
    wrap.appendChild(v); wrap.appendChild(skip);
    document.body.appendChild(wrap);
    function end() {
      if (finished) return; finished = true;
      wrap.classList.add("is-done");
      setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 450);
      done();
    }
    var start = setTimeout(end, 3500);
    v.addEventListener("playing", function () { clearTimeout(start); setTimeout(end, 9000); });
    v.addEventListener("ended", end);
    v.addEventListener("error", end);
    var p = v.play(); if (p && p.catch) p.catch(end);
  }
  function hideLoader() {
    if (!loader) return;
    var l = loader; loader = null;
    setTimeout(function () { l.classList.add("is-done"); setTimeout(function () { if (l.parentNode) l.parentNode.removeChild(l); }, 400); }, Math.max(0, 900 - (Date.now() - loaderAt)));
  }

  window.MMHybrid = {
    start: function (config, tools) {
      cfg = config; t = tools;
      document.body.classList.add("hybrid");
      root = document.getElementById("hybrid"); root.hidden = false;
      showLoader();
      playIntro(function () {});
      var cached = t.store.get("hybrid");
      if (cached && cached.ok && Array.isArray(cached.tabs) && cached.tabs.length) { data = cached; build(); show(cached.tabs[0]); document.body.classList.add("hy-ready"); hideLoader(); }
      startPush();
      load().then(watchPayment);
      // Fresh content each time the app comes back to the front (the website may have changed).
      document.addEventListener("visibilitychange", function () { if (!document.hidden && current !== "preview") load(); });
    }
  };
})();
