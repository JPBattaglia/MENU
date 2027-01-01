// Hybrid Mobile Apps (src/store-app/hybrid.js, owner decision Nov 8, 2026): the live content the owner's two apps'
// native screens draw from, the route, the build config's hybrid_url, and the app shell's configure step.
// Run: node --no-warnings --test booking-api/hybrid-app.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createD1 } from './test-support/d1.mjs';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const hybrid = await import('./src/store-app/hybrid.js');

const NINO_CATALOG = {
  shop: { collections: [{ id: 'retro', name: 'Retro' }, { id: 'bad id!', name: 'x' }] },
  products: [
    { id: '455597876', slug: 'skull-wave', title: 'Skull Wave', image: 'assets/products/455597876.webp', category: 'Originals', collections: ['ninos-picks'], description: 'A wave.', featured: true, price: { amount: 2500 }, accent: '#1188ff',
      options: { colors: [{ name: 'Black', hex: '#141313' }, { name: 'Bad', hex: 'red' }], sizes: ['S', 'M'] } },
    { id: '1', slug: 'Bad Slug', title: 'Nope', image: 'x.webp' },
    { id: '2', slug: 'no-image', title: 'No image', image: 'javascript:alert(1)' },
    { id: '3', slug: 'retro-tv', title: 'Retro TV', image: 'https://ninobattaglia.com/assets/products/3.webp', collections: ['retro'], price: { amount: 2700 } }
  ]
};

test('nino: designs with absolute https photos, prices, colors, sizes and in-app buy links', () => {
  const c = hybrid.ninoContent(NINO_CATALOG);
  assert.deepEqual(c.tabs, ['shop', 'ideas', 'rewards', 'cart', 'work']);
  assert.equal(c.fans_api, 'https://nino-printful-commerce-api.ijpbattaglia.workers.dev');
  assert.deepEqual(c.collections, [{ id: 'retro', name: 'Retro' }]);
  assert.deepEqual(c.products.map((p) => p.slug), ['skull-wave', 'retro-tv'], 'bad slugs and non-https images dropped; featured first');
  const p = c.products[0];
  assert.equal(p.image, 'https://ninobattaglia.com/assets/products/455597876.webp');
  assert.equal(p.price_cents, 2500);
  assert.deepEqual(p.colors, [{ name: 'Black', hex: '#141313' }]);
  assert.deepEqual(p.sizes, ['S', 'M']);
  assert.equal(p.buy_url, 'https://ninobattaglia.com/shop.html?product=455597876');
  assert.equal(p.url, 'https://ninobattaglia.com/shirts/skull-wave.html');
  assert.equal(c.links.cart, 'https://ninobattaglia.com/cart.html');
  assert.deepEqual(c.rewards.steps.map((x) => [x.at, x.tier]), [[3, 'canvas'], [6, 'hoodie']]);
});

test('menumade: the three plans with live prices, described by their included services', () => {
  const c = hybrid.menumadeContent({ ok: true, offers: [
    { code: 'BUNDLE_PRO', name: 'Pro Plan', on_sale: true, prices: { month: 27900, year: 279000 }, includes: ['MENU_CARE'] },
    { code: 'BUNDLE_STARTER', name: 'Starter Plan', on_sale: true, prices: { month: 7900, year: 79000 }, includes: ['MENU_CARE', 'REVIEW_REPLIES', 'ACCESSIBILITY_MONITORING'] },
    { code: 'BUNDLE_GROWTH', name: 'Growth Plan', on_sale: false, prices: { month: 16900 } },
    { code: 'MENU_CARE', name: 'Menu Care', on_sale: true, prices: { month: 2900 } },
    { code: 'REVIEW_REPLIES', name: 'Review Replies', on_sale: true, prices: { month: 4900 } },
    { code: 'ACCESSIBILITY_MONITORING', name: 'Accessibility Monitoring', on_sale: true, prices: { month: 3900 } }
  ] }, { now: Date.parse('2027-01-02T18:00:00Z') });
  assert.deepEqual(c.tabs, ['home', 'preview', 'plans', 'account']);
  assert.deepEqual(c.plans.map((p) => [p.name, p.month_cents, p.year_cents]), [['Starter', 7900, 79000], ['Pro', 27900, 279000]], 'off-sale plans hidden, Starter first');
  assert.equal(c.plans[0].description, 'Includes Menu Care, Review Replies and Accessibility Monitoring');
  assert.equal(c.plans[0].checkout_year, 'https://menu-made.com/contact.html?plan=BUNDLE_STARTER&interval=year');
  assert.equal(c.preview.upload_url, 'https://menu-made.com/api/inquiry');
  // Nov 10, 2026: the generators run inside the app, and the chooser says what each one's three buttons do.
  assert.deepEqual(c.generators.map((g) => [g.key, g.buttons.map((b) => b.label)]), [['menu', ['Generate menu', 'Customize', 'Make it live']], ['site', ['Generate site', 'Customize', 'Choose this site']]]);
  assert.equal(c.generators[0].state_url, 'https://menu-made.com/api/menu-preview/state/');
  assert.equal(c.generators[1].create_url, 'https://menu-made.com/api/website-preview/create');
  assert.match(c.generators[0].buttons[2].text, /MΞNU Plus from \$[\d.]+\/mo/);
  assert.deepEqual(c.services.map((v) => [v.name, v.price]), [['Menu Care', '$29/mo'], ['Review Replies', '$49/mo'], ['Accessibility Monitoring', '$39/mo']], 'services with prices; bundles are the plans');
  const off = hybrid.menumadeContent({ ok: true, offers: [{ code: 'STORE_APP_SETUP', name: 'Mobile App Setup', kind: 'ONE_TIME', on_sale: true, price_cents: 99900 }, { code: 'ONLINE_MENU_QR', name: 'Online Menu + QR', kind: 'ONE_TIME', on_sale: true, price_cents: 12900 }] }, { offCodes: ['STORE_APP_SETUP', 'STORE_APP_CARE'], now: Date.parse('2027-01-02T18:00:00Z') });
  assert.deepEqual(off.services.map((v) => v.name), ['Online Menu + QR'], 'a service switched off for sale is not listed');
  assert.match(off.services[0].price, /^From \$[\d.]+\/mo, no setup/);
  // No setup fee on any plan (owner, Dec 28, 2026). This raw wording is made permanent on the way out by
  // store-app/no-setup-words.js (setup-waiver.test.mjs checks what the app is sent).
  const nov = { now: Date.parse('2026-11-21T18:00:00Z') };
  const w = hybrid.menumadeContent({ ok: true, offers: [{ code: 'ONLINE_MENU_QR', name: 'Online Menu + QR', kind: 'ONE_TIME', on_sale: true, price_cents: 14900 }] }, nov);
  assert.equal(w.services[0].price, 'From $19.99/mo, no setup through Dec 31');
  assert.match(w.generators[0].buttons[2].text, /^Orders the design on screen: MΞNU Plus from \$19\.99\/mo, with no \$149 setup through Dec 31, for your menu online/);
  assert.equal(w.plans_note, 'Holiday special: no $149 setup on Plus or Pro through Dec 31; MΞNU Max never has one. Holiday menus are free with any plan.');
  assert.ok(c.work.length >= 4 && c.work.every((w) => /^https:\/\/menu-made\.com\/assets\/work\//.test(w.image)));
  assert.match(c.hero.image, /^https:\/\/menu-made\.com\//);
});

test('the how-to videos: every generator carries the same video as its menu-made.com page, and the app draws it', () => {
  // Owner, Nov 15, 2026: "Why are the instruction videos in the menu site not on the menu app?"
  const c = hybrid.menumadeContent({ ok: true, offers: [{ code: 'HOLIDAY_MENU', name: 'Holiday Menu', on_sale: true, price_cents: 5900 }] }, { now: Date.parse('2026-11-20T20:00:00Z') });
  const gens = [...c.generators, ...(c.seasonal || [])];
  assert.deepEqual(gens.map((g) => g.key), ['menu', 'site', 'holiday']);
  const pages = { menu: 'online-menu.html', site: 'website-design.html', holiday: 'holiday-menu.html' };
  for (const g of gens) {
    assert.match(g.video?.src || '', /^https:\/\/menu-made\.com\/assets\/video\/[a-z-]+\.mp4\?v=\d+$/, g.key);
    assert.match(g.video.poster, /^https:\/\/menu-made\.com\/assets\/video\/[a-z-]+-poster\.jpg\?v=\d+$/, g.key);
    const file = new URL(g.video.src).pathname.slice(1);
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${file} is in the repo`);
    const page = readFileSync(new URL(`../${pages[g.key]}`, import.meta.url), 'utf8');
    const versioned = file + new URL(g.video.src).search;
    assert.ok(page.includes(`src="${versioned}"`), `${pages[g.key]} plays the same file and version as the app (${versioned})`);
  }
  const screens = readFileSync(new URL('../app-shell/www/hybrid.js', import.meta.url), 'utf8');
  assert.match(screens, /function howToVideo\(g\)/);
  assert.match(screens, /webkitEnterFullscreen/, 'iPhone full screen');
  assert.match(screens, /is-filling/, 'fill-the-screen fallback for Android');
  assert.ok((screens.match(/howToVideo\(g\)/g) || []).length >= 3, 'defined, and shown on the chooser and the form');
});

test('the route answers public JSON with CORS, refuses unknown apps, and says unavailable when the source fails', async () => {
  const req = (key, method = 'GET') => new Request(`https://menu-made.com/api/app-hybrid/${key}`, { method });
  const ok = await hybrid.handleHybridContent(req('nino'), {}, 'nino', { cacheStore: null, fetchImpl: async () => Response.json(NINO_CATALOG) });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(ok.headers.get('Cache-Control'), /max-age=300/);
  assert.equal((await ok.json()).products.length, 2);
  assert.equal((await hybrid.handleHybridContent(req('other'), {}, 'other', { cacheStore: null })).status, 404);
  assert.equal((await hybrid.handleHybridContent(req('nino', 'POST'), {}, 'nino', { cacheStore: null })).status, 404);
  const down = await hybrid.handleHybridContent(req('nino'), {}, 'nino', { cacheStore: null, fetchImpl: async () => new Response('', { status: 500 }) });
  assert.equal(down.status, 503);
  assert.equal(down.headers.get('Cache-Control'), 'no-store');
});

test('only the owner\'s two apps are hybrid', () => {
  assert.equal(hybrid.hybridUrlForBundle('com.menumade.menumade'), 'https://menu-made.com/api/app-hybrid/menumade');
  assert.equal(hybrid.hybridUrlForBundle('com.menumade.ninobattaglia'), 'https://menu-made.com/api/app-hybrid/nino');
  assert.equal(hybrid.hybridUrlForBundle('com.menumade.samplecafe'), '');
});

test('the app shell: configure.mjs writes hybrid_url (and drops site_url), refuses other addresses; screens load hybrid.js', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hy-'));
  const shell = new URL('../app-shell/', import.meta.url).pathname;
  const run = (cfg) => { const f = join(dir, 'b.json'); writeFileSync(f, JSON.stringify(cfg)); return execFileSync('node', [join(shell, 'configure.mjs'), f], { encoding: 'utf8', stdio: 'pipe' }); };
  const base = { app_id: 'com.menumade.ninobattaglia', app_name: 'Nino Battaglia', brand_color: '#200705', api_base: 'https://ninos-ts.menu-made.com/app/api', site_url: 'https://ninobattaglia.com/shop.html' };
  const files = [join(shell, 'capacitor.config.json'), join(shell, 'www/config.json')];
  const before = files.map((f) => (existsSync(f) ? readFileSync(f, 'utf8') : null));
  try {
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino', intro_url: 'https://menu-made.com/assets/own-apps/nino-intro-neon.mp4', loader_url: 'https://menu-made.com/assets/own-apps/nino-loader.webp' });
    const www = JSON.parse(readFileSync(join(shell, 'www/config.json'), 'utf8'));
    assert.equal(www.hybrid_url, 'https://menu-made.com/api/app-hybrid/nino');
    assert.equal(www.site_url, undefined);
    assert.equal(www.intro_url, 'https://menu-made.com/assets/own-apps/nino-intro-neon.mp4');
    assert.equal(www.loader_url, 'https://menu-made.com/assets/own-apps/nino-loader.webp');
    assert.equal(www.loader_spin, undefined, 'an animated loader is not turned');
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino', loader_url: 'https://menu-made.com/assets/own-apps/nino-loader-logo.png', loader_spin: 8 });
    assert.equal(JSON.parse(readFileSync(join(shell, 'www/config.json'), 'utf8')).loader_spin, 8, 'a still loader turns once every 8 seconds');
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino', loader_url: 'https://menu-made.com/assets/own-apps/nino-loader-logo.png', loader_spin: 'fast' });
    assert.equal(JSON.parse(readFileSync(join(shell, 'www/config.json'), 'utf8')).loader_spin, undefined);
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino', intro_url: 'https://evil.example/x.mp4', loader_url: 'https://menu-made.com/x.svg' });
    const dropped = JSON.parse(readFileSync(join(shell, 'www/config.json'), 'utf8'));
    assert.equal(dropped.intro_url, undefined, 'an intro from anywhere but menu-made.com is left out');
    assert.equal(dropped.loader_url, undefined, 'only webp, gif or png loaders');
    // The name under the icon (owner, Nov 10, 2026): "Nino" and "MΞNU", while the listing names stay as they are.
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino', app_label: 'Nino' });
    assert.equal(JSON.parse(readFileSync(join(shell, 'capacitor.config.json'), 'utf8')).appName, 'Nino');
    assert.equal(JSON.parse(readFileSync(join(shell, 'www/config.json'), 'utf8')).app_name, 'Nino Battaglia');
    run({ ...base, app_name: 'MENU-MADE', hybrid_url: 'https://menu-made.com/api/app-hybrid/menumade', app_label: 'M\u039eNU' });
    assert.equal(JSON.parse(readFileSync(join(shell, 'capacitor.config.json'), 'utf8')).appName, 'MΞNU');
    run({ ...base, hybrid_url: 'https://menu-made.com/api/app-hybrid/nino' });
    assert.equal(JSON.parse(readFileSync(join(shell, 'capacitor.config.json'), 'utf8')).appName, 'Nino Battaglia', 'no label: the app name');
    assert.throws(() => run({ ...base, app_label: 'x'.repeat(31) }));
    assert.throws(() => run({ ...base, hybrid_url: 'https://evil.example/api/app-hybrid/nino' }));
  } finally {
    files.forEach((f, i) => (before[i] === null ? rmSync(f, { force: true }) : writeFileSync(f, before[i])));
  }
  const html = readFileSync(join(shell, 'www/index.html'), 'utf8');
  assert.ok(html.indexOf('hybrid.js') > 0 && html.indexOf('hybrid.js') < html.indexOf('app.js'), 'hybrid.js loads before app.js');
  const js = readFileSync(join(shell, 'www/hybrid.js'), 'utf8');
  assert.doesNotMatch(js, /innerHTML/, 'text only through textContent');
  // Nino's shop is bought inside the app (owner, Nov 10, 2026): no button that only sends the buyer to the website.
  assert.doesNotMatch(js, /See the design page|Open my cart/);
  // Menu-made's generators show their designs in a frame on the app's own screen (the page allows only menu-made.com).
  assert.match(html, /frame-src https:\/\/menu-made\.com/);
  assert.match(js, /Start the /); assert.doesNotMatch(js, /More about Online Menu/);
  assert.match(js, /Add to cart/); assert.match(js, /\/api\/shipping-quotes/); assert.match(js, /\/api\/checkout/);
});

test('each own app carries its home-screen label', () => {
  assert.equal(hybrid.hybridLookForBundle('com.menumade.ninobattaglia').label, 'Nino');
  assert.equal(hybrid.hybridLookForBundle('com.menumade.menumade').label, 'MΞNU');
});

test('nino: designs from the shop\'s new list join the catalog; the first 24 hours are early access and come first', () => {
  const now = 1_800_000_000;
  const c = hybrid.ninoContent(NINO_CATALOG, { designs: [
    { id: '777', title: 'Fresh Drop', image: 'https://ninobattaglia.com/x.webp', price_cents: 2500, released_at: now - 3600 },
    { id: '455597876', title: 'Skull Wave', image: 'https://x/y', released_at: now - 3 * 86400 },
    { id: '888', title: 'No picture', image: 'http://insecure/x.png', released_at: now - 10 }
  ] }, now);
  assert.deepEqual(c.products.map((p) => [p.slug, Boolean(p.early)]), [['new-777', true], ['skull-wave', false], ['retro-tv', false]]);
  assert.equal(c.products[0].buy_url, 'https://ninobattaglia.com/shop.html?product=777');
});

test('new-design pushes: one notification for the designs entering early access, never twice', async () => {
  const now = 1_800_000_000;
  const settings = new Map(); const pushes = [];
  const stmt = (sql, a) => ({
    first: async () => /FROM worker_settings/.test(sql) ? (settings.has(a[0]) ? { value: settings.get(a[0]) } : null)
      : /FROM guest_apps/.test(sql) ? { id: 'app-nino' }
      : /COUNT\(\*\) AS n FROM push_messages/.test(sql) ? { n: 0 } : null,
    run: async () => { if (/INSERT INTO worker_settings/.test(sql)) settings.set(a[0], a[1]); if (/INSERT INTO push_messages/.test(sql)) pushes.push(a); return { meta: { changes: 1 } }; },
    all: async () => ({ results: [] })
  });
  const db = { prepare: (sql) => ({ ...stmt(sql, []), bind: (...a) => stmt(sql, a) }) };
  const releases = { designs: [{ id: '1', title: 'Fresh Drop', released_at: now - 60 }, { id: '2', title: 'Old One', released_at: now - 3 * 86400 }] };
  const fetchImpl = async () => Response.json(releases);
  const env = { DB: db };
  const first = await hybrid.announceNinoDrops(env, { fetchImpl, nowSeconds: now });
  assert.deepEqual(first.announced, ['1']);
  assert.equal(pushes.length, 1);
  assert.match(pushes[0][2], /New design: Fresh Drop/);
  assert.deepEqual((await hybrid.announceNinoDrops(env, { fetchImpl, nowSeconds: now })).none, true, 'not announced twice');
});

test('the MΞNU icon has its own darker background; an app without one keeps its brand color', async () => {
  const { storeIconSvg } = await import('./src/producers/guest-app/build.js');
  assert.equal(hybrid.hybridLookForBundle('com.menumade.menumade').icon_bg, '#012a30');
  const app = { app_name: 'MENU-MADE', brand_color: '#013f45' };
  assert.match(storeIconSvg(app, { hasLogo: true, background: '#00161b' }), /<rect width="512" height="512" fill="#00161b"\/>/);
  assert.match(storeIconSvg(app, { hasLogo: true }), /fill="#013f45"/);
  assert.match(storeIconSvg(app, { hasLogo: true, background: 'nope' }), /fill="#013f45"/);
});

test('menumade: the Holiday menu generator is sent in season, in a field older app builds ignore', () => {
  const offers = [{ code: 'HOLIDAY_MENU', name: 'Holiday Menu', kind: 'ONE_TIME', on_sale: true, price_cents: 5900 }];
  const nov = hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2026-11-20T18:00:00Z') });
  assert.deepEqual(nov.generators.map((g) => g.key), ['menu', 'site'], 'the two regular generators are unchanged');
  assert.equal(nov.seasonal.length, 1);
  const g = nov.seasonal[0];
  assert.deepEqual([g.key, g.noun, g.count, g.badge], ['holiday', 'holiday menu', 6, '$39 per holiday']);
  assert.deepEqual(g.occasions, [{ key: 'christmas', label: 'Christmas' }, { key: 'newyear', label: "New Year's Eve" }]);
  assert.equal(g.create_url, 'https://menu-made.com/api/menu-preview/create');
  assert.equal(g.state_url, 'https://menu-made.com/api/menu-preview/state/');
  assert.match(g.buttons[2].text, /\$39 for one holiday.*second holiday menu this season is \$30/);
  // Holiday setup waiver (owner, Nov 20, 2026): the strip leads with it through Dec 31, as on the site.
  assert.equal(g.strip.text, "Free setup on any MΞNU plan (normally $149) until Dec 31. Get your Christmas and New Year's Eve menus online with a QR code: free with any plan, or $39 per holiday without a plan.");
  // The six designs to look through first, as the website's Holiday Menu page shows them.
  assert.deepEqual(g.designs.groups.map((x) => [x.title, x.items.map((i) => i.name).join(', ')]), [['Christmas', 'Evergreen, Candy Cane, Silent Night'], ["New Year's Eve", 'Midnight Gold, Champagne, Confetti'], ['Either holiday', 'Winter Lights, Candlelight, Silver and Gold']]);
  for (const item of g.designs.groups.flatMap((x) => x.items)) {
    const file = item.image.replace('https://menu-made.com/', '');
    assert.ok(existsSync(new URL('../' + file, import.meta.url)) && existsSync(new URL('../' + item.large.replace('https://menu-made.com/', ''), import.meta.url)), `${item.name} has its pictures on the site`);
    assert.ok(readFileSync(new URL('../holiday-menu.html', import.meta.url), 'utf8').includes(`data-large="${item.large.replace('https://menu-made.com/', '')}" alt="${item.alt}"`), `${item.name} is worded as on the site`);
  }
  assert.equal(g.popup, undefined, 'no holiday pop-up (owner, Dec 25, 2026)');
  const dec = hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2026-12-27T18:00:00Z') }).seasonal[0];
  assert.deepEqual(dec.occasions, [{ key: 'newyear', label: "New Year's Eve" }], 'after Christmas only New Year\'s Eve');
  assert.match(dec.card_text, /^Your New Year's Eve menu/);
  assert.equal(dec.strip.text, "Free setup on any MΞNU plan (normally $149) until Dec 31. Get your New Year's Eve menu online with a QR code: free with any plan, or $59 per holiday without a plan.");
  // The waiver ends by itself: from Jan 1 PT no strip carries the setup line.
  assert.ok(!hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2027-01-01T09:00:00Z') }).seasonal.some((x) => /setup/.test(x.strip?.text || '')), 'no waiver line in January');
  assert.deepEqual(hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2027-01-02T18:00:00Z') }).seasonal, [], 'gone after the season');
  // Off sale from Dec 31 PT (#562): no generator, no strip, and no Holiday Menu in Account > All services.
  assert.deepEqual(nov.services.map((s) => s.name), ['Holiday Menu'], 'listed in All services while on sale');
  const nye = hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2026-12-31T20:00:00Z') });
  assert.deepEqual([nye.seasonal, nye.services], [[], []], 'gone from the app on New Year\'s Eve, as on the site');
  assert.deepEqual(hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse('2026-11-20T18:00:00Z'), offCodes: ['HOLIDAY_MENU'] }).seasonal, [], 'gone when its Selling switch is off');
  assert.deepEqual(hybrid.menumadeContent({ ok: true, offers: [] }, { now: Date.parse('2026-11-20T18:00:00Z') }).seasonal, [], 'gone when it is not on sale');
  const js = readFileSync(new URL('../app-shell/www/hybrid.js', import.meta.url), 'utf8');
  assert.match(js, /occasion: occasions\.length \? gen\.occasion : undefined/, 'the app sends the chosen holiday with the preview');
  assert.match(js, /function allGens\(\) \{ return seasonal\(\)\.concat\(data\.generators/);
});

test('pages the MENU-MADE app opens carry mm_app=1, so the site hides its Get the app buttons there', async () => {
  const { tagAppPages } = await import('./src/store-app/hybrid.js');
  const out = tagAppPages({ a: 'https://menu-made.com/online-menu.html', b: 'https://menu-made.com/contact.html?plan=X#y', c: 'https://menu-made.com/api/menu-preview/create',
    d: 'https://menu-made.com/MENU%3D.png', e: 'https://menu-made.com/holiday-menu', f: ['https://ninobattaglia.com/shop.html'], g: 'https://menu-made.com/x.html?mm_app=1' });
  assert.deepEqual(out, { a: 'https://menu-made.com/online-menu.html?mm_app=1', b: 'https://menu-made.com/contact.html?plan=X&mm_app=1#y', c: 'https://menu-made.com/api/menu-preview/create',
    d: 'https://menu-made.com/MENU%3D.png', e: 'https://menu-made.com/holiday-menu?mm_app=1', f: ['https://ninobattaglia.com/shop.html'], g: 'https://menu-made.com/x.html?mm_app=1' });
});

test('app opens are counted per app, phone type and day, only from the apps themselves (owner, Nov 13, 2026)', async () => {
  const env = { DB: createD1(), PRODUCTION_RUNNER_SECRET: 's' };
  const open = (origin, ip = '1.1.1.1', ua = 'Phone') => hybrid.handleHybridContent(new Request('https://menu-made.com/api/app-hybrid/nino', { headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': ip, 'User-Agent': ua } }), env, 'nino', { cacheStore: null, fetchImpl: async () => Response.json(NINO_CATALOG) });
  await open('capacitor://localhost'); await open('capacitor://localhost'); await open('https://localhost', '2.2.2.2', 'Droid');
  await open(null); await open('https://ninobattaglia.com');
  const rows = env.DB.raw.prepare('SELECT platform, opens FROM app_opens ORDER BY platform').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [{ platform: 'android', opens: 1 }, { platform: 'ios', opens: 2 }], 'a website or a plain request is not an app open');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM app_open_devices').get().n, 2, 'the same phone twice in a day is one device');
  assert.match(env.DB.raw.prepare('SELECT device FROM app_open_devices LIMIT 1').get().device, /^[0-9a-f]{24}$/, 'no address or phone details are stored');
  const { weeklyNumbers } = await import('./src/marketing/weekly-numbers.js');
  const report = await weeklyNumbers(env);
  assert.match(report.rows.find(([k]) => k === 'Nino app')[1], /^Opened 3 times this week \(iPhone 2, Android 1\)/);
  assert.equal(report.rows.find(([k]) => k === 'MENU-MADE app')[1], 'Not opened this week.');
});

test('the MΞNU icon is the Christmas gear from Nov 13 to Dec 31 (Pacific), the regular gear otherwise; Nino has none', () => {
  const at = (iso) => hybrid.hybridLookForBundle('com.menumade.menumade', Date.parse(iso)).icon_file;
  assert.equal(at('2026-11-14T06:30:00Z'), 'assets/own-apps/menumade-icon-logo-xmas.png');
  // Owner, Dec 23, 2026: the New Year's gold gear to Dec 31, deep teal all the way through; from Dec 25 (his ask that day).
  assert.equal(at('2026-12-25T07:30:00Z'), 'assets/own-apps/menumade-icon-logo-xmas.png', 'still Dec 24 in San Francisco');
  assert.equal(at('2026-12-25T08:30:00Z'), 'assets/own-apps/menumade-icon-logo-newyear.png');
  assert.equal(at('2027-01-01T07:30:00Z'), 'assets/own-apps/menumade-icon-logo-newyear.png', 'still Dec 31 in San Francisco');
  const ny = hybrid.hybridLookForBundle('com.menumade.menumade', Date.parse('2026-12-28T20:00:00Z'));
  assert.deepEqual([ny.icon_bg, ny.icon_pad, ny.icon_pad_android, ny.name, ny.switch_in], ['#012a30', 0.09, 0.2, undefined, undefined]);
  assert.ok(existsSync(new URL('../assets/own-apps/menumade-icon-logo-newyear.png', import.meta.url)));
  assert.equal(at('2027-01-01T08:30:00Z'), 'assets/own-apps/menumade-icon-gear-2027.png');
  assert.equal(at('2027-11-12T20:00:00Z'), 'assets/own-apps/menumade-icon-gear-2027.png');
  // Owner, Dec 23, 2026: from Jan 1 the sticker gear, "a little bigger"; the Christmas gear keeps its own margins.
  const look = (iso) => hybrid.hybridLookForBundle('com.menumade.menumade', Date.parse(iso));
  assert.deepEqual([look('2027-01-02T20:00:00Z').icon_pad, look('2027-01-02T20:00:00Z').icon_pad_android], [0.09, 0.2]);
  assert.deepEqual([look('2026-12-20T20:00:00Z').icon_pad, look('2026-12-20T20:00:00Z').icon_pad_android], [0.14, 0.24]);
  assert.equal(look('2026-12-20T20:00:00Z').from, undefined, 'the window dates are not part of the look');
  assert.ok(existsSync(new URL('../assets/own-apps/menumade-icon-gear-2027.png', import.meta.url)));
  assert.equal(hybrid.hybridLookForBundle('com.menumade.ninobattaglia', Date.parse('2026-12-01T20:00:00Z')).icon_file, 'assets/own-apps/nino-icon-logo.png');
  assert.equal(hybrid.hybridLookForBundle('com.menumade.menumade', Date.parse('2026-12-01T20:00:00Z')).icon_bg, '#012a30');
});

test('iPhone icons switch in the app: every holiday icon is built in, the main one stays regular, content names today\'s', async () => {
  // Owner, Dec 26, 2026: "It should not require any user to force update".
  const regular = hybrid.hybridLookForBundle('com.menumade.menumade', Date.parse('2026-12-28T20:00:00Z'), { regular: true });
  assert.equal(regular.icon_file, 'assets/own-apps/menumade-icon-gear-2027.png');
  const alts = hybrid.holidayIconsForBundle('com.menumade.menumade');
  assert.deepEqual(alts.map((a) => a.name), ['christmas', 'newyear']);
  assert.equal(alts[1].look.icon_file, 'assets/own-apps/menumade-icon-logo-newyear.png');
  assert.equal(alts[0].look.from, undefined);
  for (const a of alts) assert.ok(existsSync(new URL(`../${a.look.icon_file}`, import.meta.url)));
  assert.deepEqual(hybrid.holidayIconsForBundle('com.menumade.ninobattaglia'), []);
  const realNow = Date.now;
  try {
    Date.now = () => Date.parse('2026-12-28T20:00:00Z');
    const ok = await hybrid.handleHybridContent(new Request('https://menu-made.com/api/app-hybrid/nino'), {}, 'nino', { cacheStore: null, fetchImpl: async () => Response.json(NINO_CATALOG) });
    assert.equal((await ok.json()).app_icon, '', 'Nino has no holiday icons');
    // Owner, Dec 30, 2026: a build made on a holiday has that icon as its main one, the regular one as an alternate.
    const { buildConfigFor } = await import('./src/store-app/store-build.js');
    const icons = async (at) => {
      Date.now = () => Date.parse(at);
      const db = { prepare: () => ({ bind() { return this; }, first: async () => ({ id: 'g', slug: 'menu', business_id: 'b', data_json: '{"app_name":"MENU-MADE","brand_color":"#003344"}' }), all: async () => ({ results: [] }) }) };
      const out = await buildConfigFor({ DB: db }, { id: 's', bundle_id: 'com.menumade.menumade' }, 'com.menumade.menumade');
      return out.body.ios_icons.map((i) => [i.name, i.logo_file.replace(/^.*menumade-icon-/, '')]);
    };
    assert.deepEqual(await icons('2026-12-30T20:00:00Z'), [['', 'logo-newyear.png'], ['regular', 'gear-2027.png'], ['christmas', 'logo-xmas.png']]);
    assert.deepEqual(await icons('2027-01-01T20:00:00Z'), [['', 'gear-2027.png'], ['christmas', 'logo-xmas.png'], ['newyear', 'logo-newyear.png']]);
  } finally { Date.now = realNow; }
  assert.equal(hybrid.holidayIconOn('menumade', Date.parse('2026-12-28T20:00:00Z')).name, 'newyear');
  // The app side: switches only through the native MMAppIcon plugin, to a built-in AppIcon-<name>.
  const js = readFileSync(new URL('../app-shell/www/hybrid.js', import.meta.url), 'utf8');
  assert.match(js, /matchIcon\(c\.app_icon\)/);
  assert.match(js, /"AppIcon-" \+ name/);
});

test('Jan 1: a LIVE app with a holiday icon is queued once for a rebuild (regular icon back); not in December', async () => {
  const { holidayIconRebuilds } = await import('./src/store-app/store-build.js');
  const marks = new Set(); const updates = [];
  const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({
    first: async () => (/FROM worker_settings/.test(sql) && marks.has(a[0]) ? { 1: 1 } : null),
    run: async () => {
      if (/UPDATE store_apps/.test(sql)) { updates.push(a.at(-1)); return { meta: { changes: a.at(-1) === 'com.menumade.menumade' ? 1 : 0 } }; }
      if (/INSERT INTO worker_settings/.test(sql)) marks.add(a[0]);
      return { meta: { changes: 1 } };
    }
  }) }) } };
  assert.equal((await holidayIconRebuilds(env, Date.parse('2026-12-20T20:00:00Z'))).queued, 0);
  assert.equal(updates.length, 0, 'nothing touched before Dec 25');
  // Dec 25: the New Year's gold gear is switched in, once.
  assert.equal((await holidayIconRebuilds(env, Date.parse('2026-12-26T07:20:00Z'))).queued, 1);
  assert.equal((await holidayIconRebuilds(env, Date.parse('2026-12-27T18:00:00Z'))).queued, 0, 'once for the New Year window');
  assert.equal((await holidayIconRebuilds(env, Date.parse('2027-01-01T18:00:00Z'))).queued, 1);
  assert.deepEqual(updates, ['com.menumade.menumade', 'com.menumade.menumade'], 'only the app with a holiday icon');
  assert.equal((await holidayIconRebuilds(env, Date.parse('2027-01-01T18:05:00Z'))).queued, 0, 'once a year');
  assert.equal((await holidayIconRebuilds(env, Date.parse('2027-01-09T18:00:00Z'))).queued, 0);
});
