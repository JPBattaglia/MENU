// Start page (contact.html + start.js): one plan or bundle plus one-time services, priced from the catalog.
// Runs start.js in a small fake DOM with a stubbed site catalog. Run: node --no-warnings --test menu-order.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';

const script = await readFile(new URL('./start.js', import.meta.url), 'utf8');
const markup = await readFile(new URL('./contact.html', import.meta.url), 'utf8');

const OFFERS = [
  { code: 'BUNDLE_STARTER', name: 'Starter Plan', kind: 'BUNDLE', on_sale: true, prices: { month: 7900, year: 79000 }, includes: ['MENU_CARE', 'REVIEW_REPLIES', 'ACCESSIBILITY_MONITORING'], requires_setup: null },
  { code: 'BUNDLE_GROWTH', name: 'Growth Plan', kind: 'BUNDLE', on_sale: true, prices: { month: 17900, year: 179000 }, includes: ['MENU_CARE', 'REVIEW_REPLIES', 'ACCESSIBILITY_MONITORING', 'GOOGLE_PROFILE_CARE'], requires_setup: null },
  { code: 'BUNDLE_PRO', name: 'Pro Plan', kind: 'BUNDLE', on_sale: false, prices: { month: 27900, year: 279000 }, includes: ['MENU_CARE', 'REVIEW_REPLIES', 'ACCESSIBILITY_MONITORING', 'GOOGLE_PROFILE_CARE', 'SOCIAL_POSTS', 'WEBSITE_CARE'], requires_setup: null },
  { code: 'MENU_CARE', name: 'Menu Care', kind: 'PLAN', on_sale: true, prices: { month: 2900, year: 29000 }, includes: ['MENU_CARE'], requires_setup: null },
  { code: 'BUNDLE_PREMIUM', name: 'MΞNU Max', kind: 'BUNDLE', on_sale: true, prices: { month: 7900, year: 79000 }, includes: ['MENU_PLUS', 'MENU_PRO', 'MENU_CARE', 'GOOGLE_PROFILE_CARE', 'REVIEW_REPLIES', 'ACCESSIBILITY_MONITORING', 'WEBSITE_CARE'], requires_setup: null },
  { code: 'MENU_PLUS', name: 'MΞNU Plus', kind: 'PLAN', on_sale: true, prices: { month: 1999, year: 19990 }, includes: ['MENU_PLUS'], requires_setup: null },
  { code: 'MENU_PRO', name: 'MΞNU Pro', kind: 'PLAN', on_sale: true, prices: { month: 3900, year: 39000 }, includes: ['MENU_PLUS', 'MENU_PRO', 'WEBSITE_CARE'], requires_setup: null },
  { code: 'REVIEW_REPLIES', name: 'Review Replies', kind: 'PLAN', on_sale: true, prices: { month: 4900, year: 49000 }, includes: ['REVIEW_REPLIES'], requires_setup: null },
  { code: 'GOOGLE_PROFILE_CARE', name: 'Google Profile Care', kind: 'PLAN', on_sale: true, prices: { month: 14900, year: 149000 }, includes: ['GOOGLE_PROFILE_CARE'], requires_setup: null },
  { code: 'SOCIAL_POSTS', name: 'Social Posts', kind: 'PLAN', on_sale: true, prices: { month: 12900, year: 129000 }, includes: ['SOCIAL_POSTS'], requires_setup: null },
  { code: 'WEBSITE_CARE', name: 'Website Care', kind: 'PLAN', on_sale: false, prices: { month: 4900, year: 49000 }, includes: ['WEBSITE_CARE'], requires_setup: null },
  { code: 'ACCESSIBILITY_MONITORING', name: 'Accessibility Monitoring', kind: 'PLAN', on_sale: true, prices: { month: 3900, year: 39000 }, includes: ['ACCESSIBILITY_MONITORING'], requires_setup: null },
  { code: 'GUEST_APP', name: 'Guest App', kind: 'PLAN', on_sale: true, prices: { month: 2900, year: 29000 }, includes: ['GUEST_APP'], requires_setup: 'GUEST_APP_SETUP' },
  { code: 'GUEST_APP_SETUP', name: 'Guest App Setup', kind: 'ONE_TIME', on_sale: true, price_cents: 29900 },
  { code: 'ONLINE_MENU_QR', name: 'Online Menu + QR', kind: 'ONE_TIME', on_sale: true, price_cents: 14900, menu_package: { setup_cents: 14900, hosting_first_year_cents: 0, included_pages: 3, additional_page_cents: 2000, max_pages: 50, setup_waiver: { ends: null } } },
  { code: 'HOLIDAY_MENU', name: 'Holiday Menu', kind: 'ONE_TIME', on_sale: true, price_cents: 5900 },
  { code: 'WEBSITE_PACKAGE', name: 'Website Package', kind: 'ONE_TIME', on_sale: true, price_cents: 49900 },
  { code: 'SITE_FILES', name: 'Your Website', kind: 'ONE_TIME', on_sale: true, price_cents: 29900 },
  { code: 'GOOGLE_VISIBILITY', name: 'Google Visibility', kind: 'ONE_TIME', on_sale: true, price_cents: 14900 },
  { code: 'CONVERSION_FIX', name: 'Conversion Fix', kind: 'ONE_TIME', on_sale: true, price_cents: 29900 }
];

function element() {
  const classes = new Set(), listeners = new Map();
  return {
    value: '', textContent: '', innerHTML: '', hidden: false, disabled: false, checked: false, dataset: {}, files: [], children: [], attrs: {},
    classList: { add: n => classes.add(n), remove: n => classes.delete(n), contains: n => classes.has(n), toggle(n, on = !classes.has(n)) { on ? classes.add(n) : classes.delete(n); } },
    setAttribute(n, v) { this.attrs[n] = v; }, getAttribute(n) { return this.attrs[n] ?? null; },
    addEventListener(n, fn) { if (!listeners.has(n)) listeners.set(n, []); listeners.get(n).push(fn); },
    async fire(n, event = {}) { for (const fn of listeners.get(n) || []) await fn({ preventDefault() {}, target: this, ...event }); },
    append(...kids) { this.children.push(...kids); }, appendChild(kid) { this.children.push(kid); },
    focus() { this.focused = true; }, scrollIntoView() { this.scrolled = true; },
    querySelectorAll() { return []; }, querySelector() { return this.kid || (this.kid = element()); }
  };
}

async function page(route = '', { catalogFails = false } = {}) {
  const els = new Map(), get = id => { if (!els.has(id)) els.set(id, { ...element(), id }); return els.get(id); };
  get('menuPages').value = '3'; get('optionalServices').open = false;
  const cards = new Map();
  for (const m of markup.matchAll(/<article class="service-card mm-choice" ([^>]*)>/g)) {
    const card = element();
    for (const a of m[1].matchAll(/data-([\w-]+)="([^"]*)"/g)) card.dataset[a[1]] = a[2];
    cards.set(card.dataset.code, card);
  }
  const buttons = new Map([...cards].map(([code, card]) => [code, { ...element(), dataset: { selectLabel: 'Add' }, closest: () => card }]));
  const sent = [], documents = [], tracking = [], cartSection = element();
  let failing = false;
  const [query = '', hash = ''] = route.split('#');
  const location = { search: query, hash: hash ? '#' + hash : '', href: 'https://menu-made.com/contact.html' + route, hostname: 'menu-made.com', replace(url) { this.replaced = url; } };
  let interval = 'month'; const renders = [];
  const offers = new Map(OFFERS.map(o => [o.code, o]));
  const money = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0 });
  const Catalog = {
    API: '', ready: catalogFails ? Promise.reject(new Error('down')) : Promise.resolve(offers),
    get interval() { return interval; },
    setInterval(v) { interval = v === 'year' ? 'year' : 'month'; renders.forEach(fn => fn()); },
    priceOf: (o, i) => o ? (o.prices ? o.prices[i] : o.price_cents) : null,
    label: (o, i) => o ? money(o.prices ? o.prices[i] : o.price_cents) + (o.prices ? (i === 'year' ? '/yr' : '/mo') : '') : '',
    onRender(fn) { renders.push(fn); }
  };
  Catalog.ready.catch(() => {});
  const context = {
    location, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, Map, Set, Promise, crypto: webcrypto,
    window: { location, matchMedia: () => ({ matches: true }), MenuMadeCatalog: Catalog,
      MenuMadeFunnel: { track: (...a) => tracking.push(a), tracking: () => ({ session_id: 'test-session' }) },
      MenuMadeDocuments: { validate() {}, fingerprint: async () => 'fingerprint', send: async (payload, file) => { documents.push({ payload, file }); } } },
    document: {
      getElementById: get, createElement: element, addEventListener() {}, body: { prepend() {} },
      querySelectorAll(sel) {
        if (sel === '.js-add') return [...buttons.values()];
        if (sel === '[data-choose-services]') return [];
        if (sel.includes('#cartItems button')) return [...buttons.values(), ...['clearBtn', 'continueBtn', 'backBtn', 'menuPages', 'lead_document', 'scopeConfirm'].map(get)];
        return [];
      },
      querySelector(sel) { return sel === '.cart' ? cartSection : cards.get(/data-code="([^"]+)"/.exec(sel)?.[1]) || null; }
    },
    fetch: async (url, options) => { sent.push({ url, body: JSON.parse(options.body) }); return { ok: !failing, json: async () => failing ? { error: 'Retry checkout' } : { url: 'https://checkout.stripe.com/test' } }; }
  };
  vm.runInNewContext(script, context);
  await new Promise(r => setTimeout(r, 0));
  const state = () => JSON.parse(vm.runInNewContext('JSON.stringify({ plan: order.plan, once: [...order.once] })', context));
  const fill = () => { for (const [id, v] of Object.entries({ lead_name: 'Test Buyer', lead_business: 'Test Cafe', lead_email: 'test@example.com', conversionUrl: 'https://example.com', conversionGoal: 'More reservations', googleMode: 'existing' })) get(id).value = v; get('scopeConfirm').checked = true; };
  return { context, location, get, state, fill, sent, documents, tracking, buttons, cards, setInterval: Catalog.setInterval, fail() { failing = true; }, recover() { failing = false; } };
}

test('an empty Start page charges nothing and sends nothing', async () => {
  const p = await page();
  assert.deepEqual(p.state(), { plan: null, once: [] });
  assert.equal(p.get('orderTotalRow').hidden, true);
  assert.equal(p.get('checkoutBtn').disabled, true);
  await p.get('checkoutBtn').fire('click');
  assert.equal(p.sent.length, 0);
});

test('every card on the page is a catalog offer, and no price is typed into the markup', () => {
  const codes = new Set(OFFERS.map(o => o.code));
  for (const m of markup.matchAll(/data-code="([A-Z_]+)"/g)) assert(codes.has(m[1]), m[1]);
  // Catalog price spans start with the price from tools/catalog-snapshot.json (Site prices workflow); any other $ is typed in.
  const visible = markup.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<span class="mm-price"[^>]*>[^<]*<\/span>/g, '');
  assert.doesNotMatch(visible, /\$\d/, 'prices come from the catalog');
});

test('a plan link selects that plan with its interval and shows today and the renewal', async () => {
  const p = await page('?plan=BUNDLE_GROWTH&interval=year&have=menu');
  assert.deepEqual(p.state(), { plan: 'BUNDLE_GROWTH', once: [] });
  assert.equal(p.get('cartTotal').textContent, '$1,790.00');
  assert.equal(p.get('recurringRow').hidden, false);
  assert.match(p.get('recurringTotal').textContent, /\$1,790\/yr, renews yearly/);
  assert.equal(p.get('intakeStep').classList.contains('show'), true);
  p.setInterval('month');
  assert.equal(p.get('cartTotal').textContent, '$179.00');
});

test('one plan per order: choosing another plan replaces it and says so', async () => {
  const p = await page('?plan=MENU_PLUS&have=menu');
  await p.buttons.get('BUNDLE_PREMIUM').fire('click');
  assert.deepEqual(p.state(), { plan: 'BUNDLE_PREMIUM', once: [] });
  assert.match(p.get('status').textContent, /one plan at a time/);
});

test('Guest App brings its setup, and removing the plan removes the setup', async () => {
  // Guest App has no card since the four choices (Nov 15, 2026); an old link still adds it with its setup.
  const p = await page('?plan=GUEST_APP');
  assert.deepEqual(p.state(), { plan: 'GUEST_APP', once: ['GUEST_APP_SETUP'] });
  assert.equal(p.get('cartTotal').textContent, '$328.00');
  await p.get('cartItems').fire('click', { target: { dataset: { remove: 'GUEST_APP' } } });
  assert.deepEqual(p.state(), { plan: null, once: [] });
});

test('websites start in the site generator: old Website Package links and Your Website without a design go there', async () => {
  for (const service of ['website', 'conversion', 'conversion_fix']) {
    const p = await page('?service=' + service);
    assert.equal(p.location.replaced, 'website-design.html#try-free', service);
  }
  const t = await page('?service=website&checkout=test');
  assert.equal(t.location.replaced, undefined);
  const p = await page('');
  await p.buttons.get('SITE_FILES').fire('click');
  assert.equal(p.location.href, 'website-design.html#try-free');
  assert.deepEqual(p.state(), { plan: null, once: [] });
});

test('an offer that is not on sale cannot be bought live, but can in test mode', async () => {
  const p = await page('?plan=BUNDLE_PRO');
  assert.deepEqual(p.state(), { plan: null, once: [] });
  assert.match(p.get('status').textContent, /opens soon/);
  const t = await page('?plan=BUNDLE_PRO&checkout=test&have=menu');
  assert.deepEqual(t.state(), { plan: 'BUNDLE_PRO', once: [] });
  t.fill();
  await t.get('checkoutBtn').fire('click');
  assert.equal(t.sent[0].url, '/api/create-checkout-test');
});

test('menu page count is priced from the catalog package and invalid counts block checkout', async () => {
  // Menus come with a plan (Nov 19, 2026): no plan has a setup fee (Dec 28, 2026), and only
  // pages past 3 are charged.
  const plus = await page('?service=menu');
  for (const [pages, total] of [['1', '$19.99'], ['4', '$39.99']]) {
    plus.get('menuPages').value = pages; await plus.get('menuPages').fire('input');
    assert.equal(plus.get('cartTotal').textContent, total);
  }
  const p = await page('?plan=MENU_CARE&interval=month');
  for (const [pages, total] of [['1', '$29.00'], ['3', '$29.00'], ['4', '$49.00'], ['50', '$969.00']]) {
    p.get('menuPages').value = pages; await p.get('menuPages').fire('input');
    assert.equal(p.get('cartTotal').textContent, total);
  }
  for (const value of ['', '0', '51', '2.5']) {
    p.get('menuPages').value = value; await p.get('menuPages').fire('input');
    assert.equal(p.get('checkoutBtn').disabled, true);
  }
});

test('checkout sends the plan with its interval, one-time items, and the short briefs', async () => {
  const p = await page('?plan=BUNDLE_PREMIUM&interval=year&have=menu&add=GOOGLE_VISIBILITY');
  p.fill();
  await p.get('checkoutBtn').fire('click');
  assert.equal(p.sent.length, 1);
  assert.equal(p.sent[0].url, '/api/create-checkout');
  assert.deepEqual(p.sent[0].body.items, [{ key: 'BUNDLE_PREMIUM', qty: 1, interval: 'year' }, { key: 'GOOGLE_VISIBILITY', qty: 1 }]);
  assert.equal(p.sent[0].body.interval, 'year');
  assert.match(p.sent[0].body.customer.notes, /^Google: existing profile/);
});

test('your own plan from the plans page: the picks, the one-time services and the total reach checkout', async () => {
  const p = await page('?custom=SOCIAL_POSTS,MENU_CARE,ACCESSIBILITY_MONITORING&add=google&interval=month&have=menu');
  const s = p.state();
  assert.equal(s.plan, 'CUSTOM_PLAN');
  assert.deepEqual(s.once, ['GOOGLE_VISIBILITY']);
  // $29 + $129 + $39 = $197, 20% off = $157.60 -> $157, plus $149 once.
  assert.equal(p.get('cartTotal').textContent, '$306.00');
  p.fill();
  await p.get('checkoutBtn').fire('click');
  assert.equal(p.sent.length, 1);
  assert.deepEqual(p.sent[0].body.items, [
    { key: 'CUSTOM_PLAN', qty: 1, interval: 'month', includes: ['MENU_CARE', 'SOCIAL_POSTS', 'ACCESSIBILITY_MONITORING'] },
    { key: 'GOOGLE_VISIBILITY', qty: 1 }
  ]);
  const one = await page('?custom=MENU_CARE&have=menu');
  assert.equal(one.state().plan, 'MENU_CARE', 'one service is that service on its own');
  const overlap = await page('?custom=GOOGLE_PROFILE_CARE,REVIEW_REPLIES');
  assert.equal(overlap.state().plan, 'GOOGLE_PROFILE_CARE', 'Google Profile Care already answers reviews');
});

test('each plan starts from its foundation (owner, Nov 19, 2026): every menu plan brings the menu with no setup fee (Dec 28, 2026); an old Website Care link opens Pro', async () => {
  const pro = await page('?plan=MENU_PRO&interval=month');
  assert.deepEqual(pro.state(), { plan: 'MENU_PRO', once: ['ONLINE_MENU_QR'] }, 'Pro brings Online Menu + QR');
  assert.equal(pro.get('cartTotal').textContent, '$39.00', 'only the plan: no setup fee');
  assert.equal(pro.get('menuSetupAmount').textContent, 'Included with your plan');
  assert.match(pro.get('menuPlanNote').textContent, /with no setup fee/);
  assert.match(pro.get('menuPlanNote').textContent, /Already have a menu with us\? Remove it/);
  await pro.get('cartItems').fire('click', { target: { dataset: { remove: 'ONLINE_MENU_QR' } } });
  assert.deepEqual(pro.state(), { plan: 'MENU_PRO', once: [] }, 'removing the menu keeps Pro for the menu they have');
  const existing = await page('?plan=MENU_PRO&have=menu');
  assert.deepEqual(existing.state(), { plan: 'MENU_PRO', once: [] }, 'links to existing menu customers add nothing');

  // Max: the setup is free, monthly or yearly.
  const max = await page('?plan=BUNDLE_PREMIUM&interval=month');
  assert.deepEqual(max.state(), { plan: 'BUNDLE_PREMIUM', once: ['ONLINE_MENU_QR'] });
  assert.equal(max.get('cartTotal').textContent, '$79.00', 'no setup fee with Max');
  assert.equal(max.get('menuSetupAmount').textContent, 'Included with your plan');

  const plus = await page('?plan=MENU_PLUS&interval=month');
  assert.deepEqual(plus.state(), { plan: 'MENU_PLUS', once: ['ONLINE_MENU_QR'] });
  assert.equal(plus.get('cartTotal').textContent, '$19.99', 'only the plan: no setup fee');
  // A menu on its own brings Plus (no free plan); Pro is one tap in "Your menu plan"; taking the plan off blocks checkout.
  const menuOnly = await page('?service=menu');
  assert.deepEqual(menuOnly.state(), { plan: 'MENU_PLUS', once: ['ONLINE_MENU_QR'] });
  const tap = (code) => menuOnly.get('menuAddon').fire('click', { target: { closest: (sel) => sel === '[data-plan-add]' ? { dataset: { planAdd: code } } : null } });
  await tap('MENU_PRO');
  assert.equal(menuOnly.state().plan, 'MENU_PRO');
  await tap('MENU_PRO');
  assert.deepEqual(menuOnly.state(), { plan: null, once: ['ONLINE_MENU_QR'] });
  assert.match(menuOnly.get('orderProblem').textContent, /comes with a plan: MΞNU Plus, Pro or Max/);
  assert.equal(menuOnly.get('checkoutBtn').disabled, true);

  const wc = await page('?plan=WEBSITE_CARE');
  assert.deepEqual(wc.state(), { plan: 'MENU_PRO', once: ['ONLINE_MENU_QR'] }, 'Website Care is off sale (Dec 29, 2026): its old links open Pro, which hosts the website');
  assert.equal(wc.get('orderProblem').hidden, true, 'Pro checks out with or without a site');
  assert.match(wc.get('siteNudge').children[0].href, /^website-design\.html\?then=plan%3DMENU_PRO/, 'and offers the site generator');
  const site = await page('?plan=WEBSITE_CARE&service=sitefiles');
  assert.equal(site.get('orderProblem').hidden, true);
});

test('briefs are validated before payment', async () => {
  const g = await page('?service=google');
  g.fill(); g.get('googleMode').value = '';
  await g.get('checkoutBtn').fire('click');
  assert.equal(g.sent.length, 0);
});

test('old service links still work', async () => {
  for (const [service, code] of [['menu', 'ONLINE_MENU_QR'], ['google', 'GOOGLE_VISIBILITY'], ['accessibility', 'ACCESSIBILITY_MONITORING'], ['app', 'GUEST_APP'], ['__proto__', null]]) {
    const p = await page('?service=' + service);
    const s = p.state();
    assert.equal(s.plan === code || s.once.includes(code) || (code === null && !s.plan && !s.once.length), true, service);
  }
});

test('a menu upload is sent once even when checkout is retried', async () => {
  const p = await page('?service=menu');
  p.fill(); p.fail();
  p.get('lead_document').files = [{ name: 'menu.pdf' }];
  await p.get('checkoutBtn').fire('click');
  p.recover();
  await p.get('checkoutBtn').fire('click');
  assert.equal(p.documents.length, 1);
  assert.equal(p.sent[1].body.menu_pages, 3);
  assert.match(p.sent[1].body.customer.notes, /^Menu: 3 pages;/);
  assert.match(p.sent[1].body.customer.notes, /Document ref:/);
});

test('if prices cannot load, nothing can be bought and the buyer is told', async () => {
  const p = await page('?plan=BUNDLE_PREMIUM', { catalogFails: true });
  assert.deepEqual(p.state(), { plan: null, once: [] });
  assert.match(p.get('status').textContent, /Prices could not be loaded/);
  assert.equal(p.buttons.get('BUNDLE_PREMIUM').disabled, true);
});

// Holiday menus are sold only while their card is on the Start page (season over, owner, Dec 31, 2026).
const HOLIDAY_ON = markup.includes('data-code="HOLIDAY_MENU"');
test('out of season an old holiday link adds nothing to the order', { skip: HOLIDAY_ON }, async () => {
  const p = await page('?service=holiday&preview=' + 'a'.repeat(36));
  assert.deepEqual(p.state().once, []);
});
test('Holiday Menu with MΞNU Plus checks out without Online Menu + QR (owner, Nov 18, 2026: test checkout was refused)', { skip: !HOLIDAY_ON }, async () => {
  const p = await page('?service=holiday&preview=' + 'a'.repeat(36));
  assert.deepEqual(p.state().once, ['HOLIDAY_MENU']);
  vm.runInNewContext("add('MENU_PLUS')", p.context);
  assert.deepEqual(p.state(), { plan: 'MENU_PLUS', once: ['HOLIDAY_MENU'] }, 'Plus does not bring a second menu');
  assert.equal(vm.runInNewContext("add('ONLINE_MENU_QR')", p.context), false, 'the everyday menu checks out on its own');
  p.fill();
  await p.get('checkoutBtn').fire('click');
  assert.equal(p.sent.at(-1).url, '/api/create-checkout');
  assert.deepEqual(p.sent.at(-1).body.items.map(i => i.key), ['MENU_PLUS', 'HOLIDAY_MENU']);
  // Plus first, then the Holiday Menu: the menu Plus brought is swapped for the holiday one.
  const q = await page('?plan=MENU_PLUS&interval=month');
  assert.deepEqual(q.state().once, ['ONLINE_MENU_QR']);
  vm.runInNewContext("holidayPreview = '" + 'b'.repeat(36) + "'; add('HOLIDAY_MENU')", q.context);
  assert.deepEqual(q.state(), { plan: 'MENU_PLUS', once: ['HOLIDAY_MENU'] });
});

// A hosted website in Pro and Max (owner, Dec 29, 2026).
const SITE_LINK = `&wpreview=${'a'.repeat(36)}&design=bistro`;
test('Pro and Max host the website: $299 once on monthly billing, included on yearly, and neither plan makes you pick a site first', async () => {
  const p = await page('?service=sitefiles&plan=MENU_PRO&interval=month&have=menu' + SITE_LINK);
  assert.deepEqual(p.state(), { plan: 'MENU_PRO', once: ['SITE_FILES'] });
  assert.equal(p.get('cartTotal').textContent, '$338.00', '$39 + $299');
  p.setInterval('year');
  assert.equal(p.get('cartTotal').textContent, '$390.00', 'the build is included yearly');
  assert.equal(p.get('orderProblem').hidden, true);
  const max = await page('?plan=BUNDLE_PREMIUM&interval=year');
  assert.equal(max.get('orderProblem').hidden, true, 'Max checks out without a website');
  assert.equal(max.get('checkoutBtn').disabled, false);
  assert.equal(max.get('siteNudge').hidden, false);
  assert.match(max.get('siteNudge').textContent, /Your plan includes your website/);
  max.setInterval('month');
  assert.match(max.get('siteNudge').textContent, /\$299 once to build it/);
  const plus = await page('?plan=MENU_PLUS');
  assert.equal(plus.get('siteNudge').hidden, true, 'Plus has no website');
});
