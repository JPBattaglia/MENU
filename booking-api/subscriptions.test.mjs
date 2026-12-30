// Stage 3: subscription engine. Catalog rows, subscription checkout, webhooks -> subscriptions,
// entitlements and period jobs, renewals, cancel, failed payments, annual plans, plan changes, billing portal.
// Runs against the real migration and a fake Stripe that keeps subscriptions in memory.
// Run: node --no-warnings --test booking-api/subscriptions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createD1, createR2 } from './test-support/d1.mjs';

const { default: worker } = await import('./src/worker.js');
const { runDailySubscriptionPass } = await import('./src/subscriptions/daily.js');
const { addMonths, serviceMonthsDue } = await import('./src/subscriptions/periods.js');
const { billingPortalLink } = await import('./src/subscriptions/portal.js');

const catalog = JSON.parse(readFileSync(new URL('./subscription-catalog.json', import.meta.url), 'utf8'));
const migration = readFileSync(new URL('./migrations/0001_subscription_catalog.sql', import.meta.url), 'utf8');
const SECRET_TEST = 'whsec_test_placeholder';
const SECRET_LIVE = 'whsec_live_placeholder';
const DAY = 86400;
const unix = (iso) => Math.floor(Date.parse(iso) / 1000);

function setup() {
  const DB = createD1();
  DB.raw.exec('PRAGMA foreign_keys = ON');
  const t = '2026-09-04T00:00:00.000Z';
  const sql = (q, ...a) => DB.raw.prepare(q).run(...a);
  // Existing live one-time offers (Oct 25, 2026) the migration builds on.
  for (const [code, slug, price, wf] of [['ONLINE_MENU_QR', 'online-menu-qr', 14900, 'MENU_QR_V1'], ['GOOGLE_VISIBILITY', 'google-visibility', 14900, 'GOOGLE_VISIBILITY_V1'], ['CONVERSION_FIX', 'conversion-fix', 29900, 'CONVERSION_FIX_V1']]) {
    sql(`INSERT INTO offers (id, created_at, updated_at, code, name, category, status, billing_type, fulfillment_type, requires_approval, requires_assets, default_workflow_key, public_slug, sort_order, is_public, is_featured, cta_text)
         VALUES (?, ?, ?, ?, ?, 'OTHER', 'ACTIVE', 'ONE_TIME', 'DIGITAL', 0, 0, ?, ?, 1, 1, 0, 'Get Started')`, `offer_${code.toLowerCase()}`, t, t, code, code, wf, slug);
    sql(`INSERT INTO offer_versions (id, offer_id, version_number, created_at, effective_from, status, price_cents, currency, scope_json, stripe_price_id)
         VALUES (?, ?, 1, ?, ?, 'ACTIVE', ?, 'USD', '{}', ?)`, `offerv1_${code.toLowerCase()}`, `offer_${code.toLowerCase()}`, t, t, price, catalog.one_time[code].price);
  }
  DB.raw.exec(migration);
  DB.raw.exec(readFileSync(new URL('./migrations/0007_plan_settings.sql', import.meta.url), 'utf8'));
  DB.raw.exec(readFileSync(new URL('./migrations/0013_google_connections.sql', import.meta.url), 'utf8'));
  DB.raw.exec(readFileSync(new URL('./migrations/0014_review_replies.sql', import.meta.url), 'utf8'));
  DB.raw.exec(readFileSync(new URL('./migrations/0015_google_profile_care.sql', import.meta.url), 'utf8'));
  DB.raw.exec(readFileSync(new URL('./migrations/0038_custom_plan.sql', import.meta.url), 'utf8'));

  const stripe = { sessions: [], subscriptions: new Map(), customers: new Map(), portal: [], deleted: [], keys: [] };
  const emails = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    if (u.hostname === 'api.resend.com') {
      emails.push(JSON.parse(init.body));
      return Response.json({ id: `email_${emails.length}` });
    }
    assert.equal(u.hostname, 'api.stripe.com');
    stripe.keys.push(init.headers.Authorization);
    const params = new URLSearchParams(init.body || '');
    let m;
    if (method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      const id = `cs_test_${stripe.sessions.length + 1}`;
      stripe.sessions.push({ id, params });
      return Response.json({ id, url: `https://checkout.stripe.com/c/pay/${id}` });
    }
    if (method === 'GET' && (m = /^\/v1\/subscriptions\/(.+)$/.exec(u.pathname))) {
      assert.equal(u.searchParams.get('expand[]'), 'items.data.price.product');
      const sub = stripe.subscriptions.get(decodeURIComponent(m[1]));
      return sub ? Response.json(sub) : Response.json({ error: { message: 'No such subscription' } }, { status: 404 });
    }
    if (method === 'GET' && (m = /^\/v1\/customers\/(.+)$/.exec(u.pathname))) {
      return Response.json(stripe.customers.get(m[1]) || { id: m[1], test_clock: null, metadata: {} });
    }
    if (method === 'POST' && u.pathname === '/v1/billing_portal/sessions') {
      stripe.portal.push(Object.fromEntries(params));
      return Response.json({ id: 'bps_1', url: 'https://billing.stripe.com/p/session/test_1' });
    }
    throw new Error(`Unexpected Stripe call ${method} ${u.pathname}`);
  };
  const env = {
    DB, ASSETS: createR2(),
    STRIPE_SECRET_KEY: 'sk_live_placeholder', STRIPE_SECRET_KEY_TEST: 'sk_test_placeholder',
    STRIPE_WEBHOOK_SECRET: SECRET_LIVE, STRIPE_WEBHOOK_SECRET_TEST: SECRET_TEST,
    RESEND_API_KEY: 're_test', PRODUCTION_RUNNER_SECRET: 'runner-secret-placeholder', OWNER_EMAIL: 'owner@example.com'
  };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const call = (path, init) => worker.fetch(new Request(`https://menu-made.com${path}`, init), env, ctx);
  const checkout = async (body, live = false) => {
    const res = await call(live ? '/api/create-checkout' : '/api/create-checkout-test', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://menu-made.com' }, body: JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() };
  };
  let eventCounter = 0;
  const webhook = async (type, object, { id = `evt_${++eventCounter}`, secret = SECRET_TEST } = {}) => {
    const payload = JSON.stringify({ id, type, data: { object } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');
    const res = await call('/api/stripe-webhook', { method: 'POST', headers: { 'Stripe-Signature': `t=${ts},v1=${sig}` }, body: payload });
    return { status: res.status, body: await res.json() };
  };
  // A Stripe subscription as the 2025+ API returns it (periods on the item), for a sandbox checkout's inline price.
  const makeSub = ({ id, orderId, plan, interval = 'month', amount, start, status = 'active', trialEnd = null, customer = 'cus_test_1', includes = null }) => {
    const end = interval === 'year' ? addMonths(start, 12) : addMonths(start, 1);
    const sub = {
      id, object: 'subscription', status, customer, currency: 'usd', cancel_at_period_end: false,
      start_date: unix(start), canceled_at: null, ended_at: null, trial_end: trialEnd,
      metadata: { order_id: orderId, plan_code: plan, environment: 'sandbox', ...(includes ? { includes } : {}) },
      items: { data: [{ id: `si_${id}`, quantity: 1, current_period_start: unix(start), current_period_end: unix(end),
        price: { id: `price_inline_${id}`, unit_amount: amount, recurring: { interval }, product: { id: `prod_inline_${id}`, metadata: { plan_code: plan } } } }] }
    };
    stripe.subscriptions.set(id, sub);
    return sub;
  };
  const invoice = (sub, { id, start, end, amount, extraLines = [] }) => ({
    id, object: 'invoice', amount_paid: amount, billing_reason: 'subscription_cycle',
    parent: { type: 'subscription_details', subscription_details: { subscription: sub.id } },
    lines: { data: [...extraLines, { id: `il_${id}`, parent: { type: 'subscription_item_details', subscription_item_details: { subscription: sub.id } },
      period: { start: unix(start), end: unix(end) } }] }
  });
  const rows = (q, ...a) => DB.raw.prepare(q).all(...a).map((r) => ({ ...r }));
  const one = (q, ...a) => { const r = DB.raw.prepare(q).get(...a); return r ? { ...r } : null; };
  const jobs = (subId) => rows(`SELECT json_extract(p.metadata_json, '$.plan_code') AS plan, json_extract(p.metadata_json, '$.period_start') AS period_start, p.status, r.status AS run_status, r.trigger_type
      FROM projects p JOIN workflow_runs r ON r.project_id = p.id WHERE json_extract(p.metadata_json, '$.subscription_id') = ? ORDER BY period_start, plan`, subId);
  return { env, call, checkout, webhook, makeSub, invoice, stripe, emails, rows, one, jobs, restore: () => { globalThis.fetch = realFetch; } };
}

const GROWTH = ['ACCESSIBILITY_MONITORING', 'GOOGLE_PROFILE_CARE', 'MENU_CARE', 'REVIEW_REPLIES'];
const buyer = { name: 'Ana Ruiz', business: 'Casa Ana', email: 'ana@example.com', phone: '' };

async function growthSubscriber(h, { interval = 'month', start = '2026-10-25T18:00:00.000Z' } = {}) {
  const res = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], interval, customer: buyer });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const amount = interval === 'year' ? 179000 : 17900;
  const sub = h.makeSub({ id: 'sub_growth', orderId: res.body.order_id, plan: 'BUNDLE_GROWTH', interval, amount, start });
  const done = await h.webhook('checkout.session.completed', { id: h.stripe.sessions.at(-1).id, object: 'checkout.session', mode: 'subscription',
    subscription: 'sub_growth', customer: 'cus_test_1', amount_total: amount, currency: 'usd', payment_status: 'paid', metadata: { order_id: res.body.order_id } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const row = h.one(`SELECT * FROM subscriptions WHERE provider_subscription_id = 'sub_growth'`);
  return { res, sub, row };
}

test('catalog migration matches subscription-catalog.json and keeps everything off sale', () => {
  const h = setup();
  try {
    for (const [code, plan] of Object.entries({ ...catalog.subscriptions, ...catalog.bundles })) {
      const versions = h.rows(`SELECT v.billing_interval, v.price_cents, v.stripe_price_id, v.scope_json, o.is_public, o.billing_type
        FROM offers o JOIN offer_versions v ON v.offer_id = o.id WHERE o.code = ? ORDER BY v.version_number`, code);
      assert.deepEqual(versions.map((v) => [v.billing_interval, v.price_cents, v.stripe_price_id]),
        [['MONTH', plan.monthly.amount, plan.monthly.price], ['YEAR', plan.annual.amount, plan.annual.price]], code);
      assert.ok(versions.every((v) => v.is_public === 0 && v.billing_type === 'RECURRING'));
      assert.deepEqual(JSON.parse(versions[0].scope_json).includes, plan.includes || [code]);
    }
    for (const code of ['WEBSITE_PACKAGE', 'GUEST_APP_SETUP']) {
      assert.equal(h.one(`SELECT v.stripe_price_id FROM offers o JOIN offer_versions v ON v.offer_id = o.id WHERE o.code = ?`, code).stripe_price_id, catalog.one_time[code].price);
    }
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM workflow_definitions WHERE status = 'ACTIVE'`).n, 9);
  } finally { h.restore(); }
});

test('public offers list stays unchanged: no plan is on sale yet', async () => {
  const h = setup();
  try {
    const body = await (await h.call('/api/offers')).json();
    assert.deepEqual(body.offers.map((o) => o.code).sort(), ['CONVERSION_FIX', 'GOOGLE_VISIBILITY', 'ONLINE_MENU_QR']);
  } finally { h.restore(); }
});

test('site catalog lists every plan with monthly and annual prices, bundle contents and on-sale flags', async () => {
  const h = setup();
  try {
    const res = await h.call('/api/catalog');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Cache-Control'), /max-age=60/);
    const body = await res.json();
    const by = Object.fromEntries(body.offers.map((o) => [o.code, o]));
    for (const [code, entry] of Object.entries({ ...catalog.subscriptions, ...catalog.bundles })) {
      assert.deepEqual(by[code].prices, { month: entry.monthly.amount, year: entry.annual.amount }, code);
      assert.equal(by[code].on_sale, false, code);
    }
    assert.equal(by.BUNDLE_GROWTH.kind, 'BUNDLE');
    assert.deepEqual(by.BUNDLE_GROWTH.includes, catalog.bundles.BUNDLE_GROWTH.includes);
    assert.equal(by.GUEST_APP.requires_setup, 'GUEST_APP_SETUP');
    assert.equal(by.WEBSITE_PACKAGE.price_cents, catalog.one_time.WEBSITE_PACKAGE.amount);
    assert.equal(by.ONLINE_MENU_QR.on_sale, true);
    assert.equal(by.ONLINE_MENU_QR.kind, 'ONE_TIME');
    // Holiday setup waiver (owner, Nov 20, 2026): set through Dec 31, 2026 PT, null after.
    const waiverOn = true; // no setup fee on any plan (owner, Dec 28, 2026)
    assert.deepEqual(by.ONLINE_MENU_QR.menu_package, { setup_cents: 14900, hosting_first_year_cents: 0, included_pages: 3, additional_page_cents: 2000, max_pages: 50, setup_waiver: waiverOn ? { ends: null } : null });
    h.env.DB.raw.prepare(`UPDATE offers SET is_public = 1 WHERE code = 'BUNDLE_STARTER'`).run();
    const after = Object.fromEntries((await (await h.call('/api/catalog')).json()).offers.map((o) => [o.code, o]));
    assert.equal(after.BUNDLE_STARTER.on_sale, true);
  } finally { h.restore(); }
});

test('sandbox Growth checkout opens a subscription-mode session; annual uses the yearly price', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], interval: 'month', customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.mode, 'subscription');
    const p = h.stripe.sessions[0].params;
    assert.equal(p.get('mode'), 'subscription');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '17900');
    assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
    assert.equal(p.get('line_items[0][price_data][product_data][metadata][plan_code]'), 'BUNDLE_GROWTH');
    assert.equal(p.get('subscription_data[metadata][order_id]'), res.body.order_id);
    assert.equal(p.get('subscription_data[metadata][environment]'), 'sandbox');
    assert.equal(p.get('customer_email'), 'ana@example.com');
    assert.equal(h.stripe.keys[0], 'Bearer sk_test_placeholder');
    const order = h.one(`SELECT total_cents FROM orders WHERE id = ?`, res.body.order_id);
    assert.equal(order.total_cents, 17900);

    const annual = await h.checkout({ items: [{ key: 'growth-plan' }], interval: 'annual', customer: buyer });
    assert.equal(annual.status, 200);
    const q = h.stripe.sessions[1].params;
    assert.equal(q.get('line_items[0][price_data][unit_amount]'), '179000');
    assert.equal(q.get('line_items[0][price_data][recurring][interval]'), 'year');
  } finally { h.restore(); }
});

test('a setup rides along as a one-time line in the same subscription checkout', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'GOOGLE_VISIBILITY' }, { key: 'GOOGLE_PROFILE_CARE' }], customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const p = h.stripe.sessions[0].params;
    assert.equal(p.get('mode'), 'subscription');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '14900');
    assert.equal(p.get('line_items[0][price_data][recurring][interval]'), null);
    assert.equal(p.get('line_items[1][price_data][recurring][interval]'), 'month');
    assert.equal(h.one(`SELECT total_cents FROM orders WHERE id = ?`, res.body.order_id).total_cents, 14900 + 14900);
  } finally { h.restore(); }
});

test('every plan starts with the menu: its setup is free with a plan that includes Menu Care (Max, or an older bundle), monthly or yearly (owner, Nov 19, 2026)', async () => {
  const h = setup();
  try {
    const year = await h.checkout({ items: [{ key: 'BUNDLE_STARTER' }, { key: 'ONLINE_MENU_QR' }], interval: 'year', menu_pages: 5, customer: buyer });
    assert.equal(year.status, 200, JSON.stringify(year.body));
    let p = h.stripe.sessions.at(-1).params;
    // 5 pages: the $149 setup is free; the 2 extra pages ($40) are still charged.
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '4000');
    assert.equal(p.get('line_items[1][price_data][recurring][interval]'), 'year');
    const menuLine = h.one(`SELECT i.line_total_cents, i.metadata_json FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'ONLINE_MENU_QR'`, year.body.order_id);
    assert.equal(menuLine.line_total_cents, 4000);
    assert.equal(JSON.parse(menuLine.metadata_json).setup_waived_cents, 14900);
    assert.equal(JSON.parse(menuLine.metadata_json).plan_hosted, 'BUNDLE_STARTER', 'the plan hosts the menu');
    const three = await h.checkout({ items: [{ key: 'BUNDLE_STARTER' }, { key: 'ONLINE_MENU_QR' }], interval: 'year', menu_pages: 3, customer: buyer });
    assert.equal(three.status, 200, JSON.stringify(three.body));
    p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'year', 'a free menu leaves only the plan on the Stripe page');
    assert.equal(p.get('line_items[1][quantity]'), null);
    assert.ok(h.one(`SELECT 1 AS ok FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'ONLINE_MENU_QR'`, three.body.order_id), 'the menu is still on the order, so it is made');
    const month = await h.checkout({ items: [{ key: 'BUNDLE_STARTER' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer });
    assert.equal(month.status, 200);
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][recurring][interval]'), 'month', 'monthly is free too');
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[1][quantity]'), null);
  } finally { h.restore(); }
});

test('live checkout cannot sell a plan before its producer passes (automation rule)', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], customer: buyer }, true);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /isn't available yet/);
    assert.equal(h.stripe.sessions.length, 0);
  } finally { h.restore(); }
});

test('cart rules: one plan, business required, Website Package trial, Guest App needs its setup', async () => {
  const h = setup();
  try {
    let res = await h.checkout({ items: [{ key: 'MENU_CARE' }, { key: 'REVIEW_REPLIES' }], customer: buyer });
    assert.equal(res.status, 400); assert.match(res.body.error, /one plan or bundle/);
    res = await h.checkout({ items: [{ key: 'MENU_CARE' }], customer: { ...buyer, business: '' } });
    assert.equal(res.status, 400); assert.match(res.body.error, /Business name/);
    res = await h.checkout({ items: [{ key: 'MENU_CARE' }], interval: 'weekly', customer: buyer });
    assert.equal(res.status, 400); assert.match(res.body.error, /monthly or annual/);
    res = await h.checkout({ items: [{ key: 'GUEST_APP' }], customer: buyer });
    assert.equal(res.status, 400); assert.match(res.body.error, /setup/);
    res = await h.checkout({ items: [{ key: 'WEBSITE_PACKAGE' }, { key: 'BUNDLE_STARTER' }], customer: buyer });
    assert.equal(res.status, 400); assert.match(res.body.error, /Website Care/);
    assert.equal(h.stripe.sessions.length, 0);

    res = await h.checkout({ items: [{ key: 'WEBSITE_PACKAGE' }], customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.plan, 'WEBSITE_CARE');
    const p = h.stripe.sessions[0].params;
    assert.equal(p.get('subscription_data[trial_period_days]'), '90');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '49900');
    assert.equal(p.get('line_items[1][price_data][unit_amount]'), '4900');
    assert.equal(h.one(`SELECT total_cents FROM orders WHERE id = ?`, res.body.order_id).total_cents, 49900, 'nothing charged for Care during the trial');

    res = await h.checkout({ items: [{ key: 'WEBSITE_PACKAGE' }, { key: 'BUNDLE_PRO' }], customer: buyer });
    assert.equal(res.status, 200);
    assert.equal(h.stripe.sessions[1].params.get('subscription_data[trial_period_days]'), null);
    res = await h.checkout({ items: [{ key: 'GUEST_APP_SETUP' }, { key: 'GUEST_APP' }], customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  } finally { h.restore(); }
});

test('only self-test customers on a test clock can be passed to the sandbox checkout', async () => {
  const h = setup();
  try {
    let res = await h.checkout({ items: [{ key: 'MENU_CARE' }], customer: buyer, stripe_test_customer: 'cus_random' });
    assert.equal(res.status, 400);
    res = await h.checkout({ items: [{ key: 'MENU_CARE' }], customer: buyer, stripe_test_customer: 'cus_random' }, true);
    assert.equal(res.status, 400);
    h.stripe.customers.set('cus_clock', { id: 'cus_clock', test_clock: 'clock_1', metadata: { self_test: '1' } });
    res = await h.checkout({ items: [{ key: 'MENU_CARE' }], customer: buyer, stripe_test_customer: 'cus_clock' });
    assert.equal(res.status, 200);
    assert.equal(h.stripe.sessions[0].params.get('customer'), 'cus_clock');
    assert.equal(h.stripe.sessions[0].params.get('customer_email'), null);
  } finally { h.restore(); }
});

test('Growth: checkout creates the subscription, 4 entitlements and a welcome email; invoices create 4 jobs a month, once', async () => {
  const h = setup();
  try {
    const { res, sub, row } = await growthSubscriber(h);
    assert.equal(row.status, 'ACTIVE');
    assert.equal(row.billing_interval, 'MONTH');
    assert.equal(row.amount_cents, 17900);
    assert.equal(row.offer_id, 'offer_bundle_growth');
    assert.deepEqual(h.rows(`SELECT entitlement_type, status FROM entitlements WHERE subscription_id = ? ORDER BY entitlement_type`, row.id)
      .map((e) => `${e.entitlement_type}:${e.status}`), GROWTH.map((p) => `${p}:ACTIVE`));
    // The checkout order is a record of the purchase; no one-time work, so no project from it.
    assert.equal(h.one(`SELECT status FROM orders WHERE id = ?`, res.body.order_id).status, 'COMPLETED');
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM projects WHERE order_id = ?`, res.body.order_id).n, 0);
    const welcome = h.emails.find((e) => e.subject === 'Your Growth Plan is active');
    assert.ok(welcome, 'welcome email sent');
    assert.match(welcome.text, new RegExp(`/api/billing-portal/${row.id}\\?t=`));
    // Owner, Nov 12, 2026: a plan with Menu Care gets its request link in the welcome email; no Website Care, no website link.
    assert.match(welcome.text, new RegExp(`Request a menu change: https://menu-made\\.com/api/menu-care/${row.id}\\?t=`));
    assert.doesNotMatch(welcome.text, /Request a website change/);
    // Owner, Nov 12, 2026: the success page for a plan-only order says the plan is active, not "couldn't load".
    const onboarding = await (await h.call(`/api/onboarding?order_id=${res.body.order_id}&session_id=${h.one(`SELECT stripe_checkout_session_id AS s FROM orders WHERE id = ?`, res.body.order_id).s}`)).json();
    assert.equal(onboarding.ok, true, JSON.stringify(onboarding));
    assert.equal(onboarding.plan_only, true);
    assert.deepEqual(onboarding.plans, ['Growth Plan']);

    const p1 = { start: '2026-10-25T18:00:00.000Z', end: '2026-11-25T18:00:00.000Z' };
    const inv1 = h.invoice(sub, { id: 'in_1', ...p1, amount: 17900 });
    assert.equal((await h.webhook('invoice.paid', inv1)).status, 200);
    let jobs = h.jobs(row.id);
    assert.deepEqual(jobs.map((j) => j.plan), GROWTH);
    assert.ok(jobs.every((j) => j.status === 'READY' && j.run_status === 'QUEUED' && j.trigger_type === 'SUBSCRIPTION_PERIOD'));
    const periodOrder = h.one(`SELECT * FROM orders WHERE id = (SELECT order_id FROM projects WHERE json_extract(metadata_json, '$.subscription_id') = ? LIMIT 1)`, row.id);
    assert.equal(periodOrder.payment_status, 'PAID');
    assert.equal(periodOrder.total_cents, 17900);

    // Stripe redelivers the event, and sends a second event for the same invoice: nothing new.
    assert.equal((await h.webhook('invoice.paid', inv1, { id: 'evt_dup' })).status, 200);
    assert.equal((await h.webhook('invoice.paid', inv1, { id: 'evt_dup' })).body.duplicate, true);
    assert.equal(h.jobs(row.id).length, 4);

    // Next month renews.
    const p2 = { start: p1.end, end: addMonths(p1.end, 1) };
    sub.items.data[0].current_period_start = unix(p2.start);
    sub.items.data[0].current_period_end = unix(p2.end);
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_2', ...p2, amount: 17900 }));
    jobs = h.jobs(row.id);
    assert.equal(jobs.length, 8);
    assert.deepEqual(jobs.filter((j) => j.period_start === p2.start).map((j) => j.plan), GROWTH);
    assert.equal(h.one(`SELECT current_period_start FROM subscriptions WHERE id = ?`, row.id).current_period_start, p2.start);
  } finally { h.restore(); }
});

test('invoice.paid arriving before checkout.session.completed still creates the subscription and its jobs', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'BUNDLE_STARTER' }], customer: buyer });
    const start = '2026-10-25T18:00:00.000Z';
    const sub = h.makeSub({ id: 'sub_early', orderId: res.body.order_id, plan: 'BUNDLE_STARTER', amount: 7900, start });
    const r = await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_e', start, end: addMonths(start, 1), amount: 7900 }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const row = h.one(`SELECT id, status FROM subscriptions WHERE provider_subscription_id = 'sub_early'`);
    assert.equal(row.status, 'ACTIVE');
    assert.deepEqual(h.jobs(row.id).map((j) => j.plan), ['ACCESSIBILITY_MONITORING', 'MENU_CARE', 'REVIEW_REPLIES']);
  } finally { h.restore(); }
});

test('cancel ends entitlements and no later period creates jobs', async () => {
  const h = setup();
  try {
    const { sub, row } = await growthSubscriber(h);
    const start = '2026-10-25T18:00:00.000Z';
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_1', start, end: addMonths(start, 1), amount: 17900 }));
    sub.status = 'canceled'; sub.canceled_at = unix('2026-11-01T00:00:00.000Z'); sub.ended_at = sub.canceled_at;
    assert.equal((await h.webhook('customer.subscription.deleted', sub)).status, 200);
    assert.equal(h.one(`SELECT status FROM subscriptions WHERE id = ?`, row.id).status, 'CANCELLED');
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM entitlements WHERE subscription_id = ? AND status != 'EXPIRED'`, row.id).n, 0);
    // Even a stray invoice event later creates nothing.
    const later = addMonths(start, 1);
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_late', start: later, end: addMonths(later, 1), amount: 17900 }));
    await runDailySubscriptionPass(h.env, { force: true, now: new Date('2027-01-10T00:00:00Z') });
    assert.equal(h.jobs(row.id).length, 4);
  } finally { h.restore(); }
});

test('a failed payment pauses new jobs until an invoice is paid again', async () => {
  const h = setup();
  try {
    const { sub, row } = await growthSubscriber(h);
    const start = addMonths('2026-10-25T18:00:00.000Z', 1);
    const failed = { ...h.invoice(sub, { id: 'in_f', start, end: addMonths(start, 1), amount: 17900 }), billing_reason: 'subscription_cycle' };
    assert.equal((await h.webhook('invoice.payment_failed', failed)).status, 200);
    assert.equal(h.one(`SELECT status FROM subscriptions WHERE id = ?`, row.id).status, 'PAST_DUE');
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM entitlements WHERE subscription_id = ? AND status = 'SUSPENDED'`, row.id).n, 4);
    assert.equal(h.jobs(row.id).length, 0);
    // The retry succeeds.
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_f', start, end: addMonths(start, 1), amount: 17900 }));
    assert.equal(h.one(`SELECT status FROM subscriptions WHERE id = ?`, row.id).status, 'ACTIVE');
    assert.equal(h.jobs(row.id).length, 4);
  } finally { h.restore(); }
});

test('annual plans are charged once a year but still get a job every month', async () => {
  const h = setup();
  try {
    const start = '2026-01-31T12:00:00.000Z';
    const { sub, row } = await growthSubscriber(h, { interval: 'year', start });
    assert.equal(row.billing_interval, 'YEAR');
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_y', start, end: addMonths(start, 12), amount: 179000 }));
    assert.equal(h.jobs(row.id).length, 4, 'the annual invoice creates the first month only');
    await runDailySubscriptionPass(h.env, { force: true, now: new Date('2026-04-15T00:00:00Z') });
    const months = [...new Set(h.jobs(row.id).map((j) => j.period_start))];
    assert.deepEqual(months, ['2026-01-31T12:00:00.000Z', '2026-02-28T12:00:00.000Z', '2026-03-31T12:00:00.000Z']);
    assert.equal(h.jobs(row.id).length, 12);
    // Running the pass again (or a day later) adds nothing new until the next month starts.
    await runDailySubscriptionPass(h.env, { force: true, now: new Date('2026-04-16T00:00:00Z') });
    assert.equal(h.jobs(row.id).length, 12);
    assert.equal(serviceMonthsDue(start, addMonths(start, 12), new Date('2027-06-01')).length, 12);
  } finally { h.restore(); }
});

test('the daily pass reconciles drift from a missed webhook', async () => {
  const h = setup();
  try {
    const { sub, row } = await growthSubscriber(h);
    sub.status = 'past_due';
    const summary = await runDailySubscriptionPass(h.env, { force: true });
    assert.deepEqual(summary.drift, [{ id: row.id, from: 'ACTIVE', to: 'PAST_DUE' }]);
    assert.equal(h.one(`SELECT status FROM subscriptions WHERE id = ?`, row.id).status, 'PAST_DUE');
    assert.equal((await runDailySubscriptionPass(h.env)).skipped, 'ran recently');
  } finally { h.restore(); }
});

test('an upgrade from Starter to Growth adds the new plan; a downgrade expires it', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'BUNDLE_STARTER' }], customer: buyer });
    const sub = h.makeSub({ id: 'sub_up', orderId: res.body.order_id, plan: 'BUNDLE_STARTER', amount: 7900, start: '2026-10-25T18:00:00.000Z' });
    await h.webhook('customer.subscription.created', sub);
    const row = h.one(`SELECT id FROM subscriptions WHERE provider_subscription_id = 'sub_up'`);
    // The portal swaps the price; live prices are matched by ID.
    sub.items.data[0].price = { id: catalog.bundles.BUNDLE_GROWTH.monthly.price, unit_amount: 17900, recurring: { interval: 'month' }, product: { id: 'prod_x', metadata: {} } };
    await h.webhook('customer.subscription.updated', sub);
    assert.equal(h.one(`SELECT offer_id FROM subscriptions WHERE id = ?`, row.id).offer_id, 'offer_bundle_growth');
    assert.equal(h.one(`SELECT status FROM entitlements WHERE subscription_id = ? AND entitlement_type = 'GOOGLE_PROFILE_CARE'`, row.id).status, 'ACTIVE');
    sub.items.data[0].price = { id: catalog.bundles.BUNDLE_STARTER.monthly.price, unit_amount: 7900, recurring: { interval: 'month' }, product: { id: 'prod_y', metadata: {} } };
    await h.webhook('customer.subscription.updated', sub);
    assert.equal(h.one(`SELECT status FROM entitlements WHERE subscription_id = ? AND entitlement_type = 'GOOGLE_PROFILE_CARE'`, row.id).status, 'EXPIRED');
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM entitlements WHERE subscription_id = ? AND status = 'ACTIVE'`, row.id).n, 3);
    assert.equal(h.emails.filter((e) => e.subject.startsWith('Your Starter Plan')).length, 1, 'welcome sent once');
  } finally { h.restore(); }
});

test('Website Care trial: trialing subscription still gets its first month of jobs', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'WEBSITE_PACKAGE' }], customer: buyer });
    const start = '2026-10-25T18:00:00.000Z';
    const sub = h.makeSub({ id: 'sub_trial', orderId: res.body.order_id, plan: 'WEBSITE_CARE', amount: 4900, start, status: 'trialing', trialEnd: unix(start) + 90 * DAY });
    await h.webhook('checkout.session.completed', { id: h.stripe.sessions[0].id, object: 'checkout.session', mode: 'subscription', subscription: 'sub_trial',
      amount_total: 49900, currency: 'usd', metadata: { order_id: res.body.order_id } });
    const row = h.one(`SELECT id, status FROM subscriptions WHERE provider_subscription_id = 'sub_trial'`);
    assert.equal(row.status, 'TRIALING');
    // The one-time Website Package gets its own project from the checkout order.
    assert.equal(h.one(`SELECT workflow_key FROM projects WHERE order_id = ?`, res.body.order_id).workflow_key, 'WEBSITE_PACKAGE_V1');
    assert.equal(h.one(`SELECT status FROM orders WHERE id = ?`, res.body.order_id).status, 'ONBOARDING_REQUIRED');
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_t', start, end: addMonths(start, 1), amount: 0 }));
    assert.deepEqual(h.jobs(row.id).map((j) => j.plan), ['WEBSITE_CARE']);
    assert.match(h.emails.at(-1).text, /free until 2027-01-23/);
  } finally { h.restore(); }
});

test('period jobs wait for their producer: the runner only picks up PRODUCE steps of workflows that have one (Menu Care)', async () => {
  const h = setup();
  try {
    const { sub, row } = await growthSubscriber(h);
    const start = '2026-10-25T18:00:00.000Z';
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_1', start, end: addMonths(start, 1), amount: 17900 }));
    for (let i = 0; i < 4; i++) await h.call('/api/production/run-next', { method: 'POST', headers: { Authorization: 'Bearer runner-secret-placeholder', 'Content-Type': 'application/json' }, body: '{}' });
    // Every Growth plan has a producer now: Menu Care runs; Accessibility Monitoring parks until the buyer gives their
    // website; Review Replies and Google Profile Care park until the buyer connects Google.
    const by = Object.fromEntries(h.jobs(row.id).map((j) => [j.plan, j.run_status]));
    assert.notEqual(by.MENU_CARE, 'QUEUED', JSON.stringify(by));
    assert.equal(by.ACCESSIBILITY_MONITORING, 'WAITING', JSON.stringify(by));
    assert.equal(by.REVIEW_REPLIES, 'WAITING', JSON.stringify(by));
    assert.equal(by.GOOGLE_PROFILE_CARE, 'WAITING', JSON.stringify(by));
  } finally { h.restore(); }
});

test('subscriptions not made by our checkout are ignored, not retried forever', async () => {
  const h = setup();
  try {
    const sub = h.makeSub({ id: 'sub_foreign', orderId: undefined, plan: 'MENU_CARE', amount: 2900, start: '2026-10-25T18:00:00.000Z' });
    delete sub.metadata.order_id;
    const r = await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_x', start: '2026-10-25T18:00:00.000Z', end: '2026-11-25T18:00:00.000Z', amount: 2900 }));
    assert.equal(r.status, 200);
    assert.equal(h.one(`SELECT COUNT(*) AS n FROM subscriptions`).n, 0);
  } finally { h.restore(); }
});

test('billing portal link opens a Stripe portal session for that subscriber only', async () => {
  const h = setup();
  try {
    const { row } = await growthSubscriber(h);
    const link = new URL(await billingPortalLink(h.env, row.id));
    const res = await h.call(link.pathname + link.search);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('Location'), 'https://billing.stripe.com/p/session/test_1');
    assert.deepEqual(h.stripe.portal, [{ customer: 'cus_test_1', return_url: 'https://menu-made.com/' }]);
    assert.equal(h.stripe.keys.at(-1), 'Bearer sk_test_placeholder', 'sandbox subscription uses the test key');
    const tampered = await h.call(`${link.pathname}?t=${link.searchParams.get('t').slice(0, -2)}xx`);
    assert.equal(tampered.status, 403);
    const other = await h.call(`/api/billing-portal/00000000-0000-4000-8000-000000000000${link.search}`);
    assert.equal(other.status, 403);
  } finally { h.restore(); }
});

test('billing page switches are limited (owner, Nov 8, 2026): each live subscription opens the configuration that fits it', async () => {
  const h = setup();
  try {
    const { row } = await growthSubscriber(h);
    h.env.DB.raw.prepare(`UPDATE entitlements SET metadata_json = json_set(COALESCE(metadata_json, '{}'), '$.environment', 'live') WHERE subscription_id = ?`).run(row.id);
    const { PORTAL_CONFIGS } = await import('./src/subscriptions/portal.js');
    const open = async () => {
      const link = new URL(await billingPortalLink(h.env, row.id));
      assert.equal((await h.call(link.pathname + link.search)).status, 303);
      return h.stripe.portal.at(-1).configuration;
    };
    const planIs = (code) => h.env.DB.raw.prepare(`UPDATE subscriptions SET offer_id = (SELECT id FROM offers WHERE code = ?) WHERE id = ?`).run(code, row.id);
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_MENU, 'Growth keeps the menu: Starter, Growth, Menu Care; no Pro without a site');
    const site = h.one(`SELECT o.id AS offer_id, v.id AS version_id FROM offers o JOIN offer_versions v ON v.offer_id = o.id WHERE o.code IN ('SITE_FILES', 'WEBSITE_PACKAGE') LIMIT 1`);
    assert.ok(site, 'a website offer exists');
    const t0 = '2026-11-08T10:00:00.000Z';
    h.env.DB.raw.prepare(`INSERT INTO orders (id, created_at, updated_at, customer_id, business_id, status, subtotal_cents, total_cents, payment_status) VALUES ('ord_site', ?, ?, ?, ?, 'PAID', 29900, 29900, 'PAID')`).run(t0, t0, row.customer_id, row.business_id);
    h.env.DB.raw.prepare(`INSERT INTO order_items (id, order_id, offer_id, offer_version_id, unit_price_cents, line_total_cents) VALUES ('oi_site', 'ord_site', ?, ?, 29900, 29900)`).run(site.offer_id, site.version_id);
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_MENU_SITE, 'with a Menu-made site, Pro is offered too');
    planIs('MENU_CARE');
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_MENU_SITE);
    planIs('BUNDLE_PRO');
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_PRO, 'Pro keeps the menu and the site: monthly <-> yearly only');
    planIs('WEBSITE_CARE');
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_WEBSITE);
    planIs('SOCIAL_POSTS');
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_OPEN, 'single services that keep nothing online switch among themselves');
    planIs('GUEST_APP');
    assert.equal(await open(), PORTAL_CONFIGS.SWITCH_GUEST_APP);
    planIs('CUSTOM_PLAN');
    assert.equal(await open(), undefined, 'your own plan uses the default, which allows no switching');
  } finally { h.restore(); }
});

// "Your own plan" (owner, Nov 6, 2026): ticked monthly services at one price, 10% off for two, 20% off for three or more.
test('your own plan: priced by the server, 10% off two services, 20% off three or more, rounded down to whole dollars', async () => {
  const h = setup();
  try {
    const two = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes: ['SOCIAL_POSTS', 'MENU_CARE'] }], interval: 'month', customer: buyer });
    assert.equal(two.status, 200, JSON.stringify(two.body));
    let p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('mode'), 'subscription');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '14200', '$29 + $129 = $158, 10% off = $142.20, rounded down');
    assert.equal(p.get('line_items[0][price_data][product_data][metadata][plan_code]'), 'CUSTOM_PLAN');
    assert.equal(p.get('subscription_data[metadata][plan_code]'), 'CUSTOM_PLAN');
    assert.equal(p.get('subscription_data[metadata][includes]'), 'MENU_CARE,SOCIAL_POSTS');
    assert.equal(h.one(`SELECT total_cents FROM orders WHERE id = ?`, two.body.order_id).total_cents, 14200);

    const three = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes: ['MENU_CARE', 'SOCIAL_POSTS', 'WEBSITE_CARE'] }], interval: 'year', customer: buyer });
    assert.equal(three.status, 200, JSON.stringify(three.body));
    p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '165600', '$2,070 a year, 20% off');
    assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'year');

    const overlap = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes: ['GOOGLE_PROFILE_CARE', 'REVIEW_REPLIES', 'MENU_CARE'] }], interval: 'month', customer: buyer });
    assert.equal(overlap.status, 200, JSON.stringify(overlap.body));
    p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('subscription_data[metadata][includes]'), 'MENU_CARE,GOOGLE_PROFILE_CARE', 'Google Profile Care already answers reviews');
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '16000', '$29 + $149 = $178, two services 10% off = $160.20, rounded down');

    const res = await h.call('/api/catalog');
    const cat = await res.json();
    assert.deepEqual(cat.custom_plan.discount_percent, { two: 10, three_or_more: 20 });
    assert.ok(!cat.offers.some((o) => o.code === 'CUSTOM_PLAN'), 'not listed as an offer of its own');
  } finally { h.restore(); }
});

test('your own plan: needs two or more listed monthly services; the Website Package still needs Website Care in it', async () => {
  const h = setup();
  try {
    for (const includes of [['MENU_CARE'], [], ['MENU_CARE', 'BUNDLE_PRO'], ['MENU_CARE', 'ONLINE_MENU_QR']]) {
      const r = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes }], interval: 'month', customer: buyer });
      assert.equal(r.status, 400, `${includes} -> ${JSON.stringify(r.body)}`);
    }
    const noCare = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes: ['MENU_CARE', 'SOCIAL_POSTS'] }, { key: 'WEBSITE_PACKAGE' }], interval: 'month', customer: buyer });
    assert.equal(noCare.status, 400);
    assert.match(noCare.body.error, /Website Care/);
    assert.equal(h.stripe.sessions.length, 0);
  } finally { h.restore(); }
});

test('your own plan: the subscription gets exactly the services picked, at the price Stripe bills, and a welcome email that reads right', async () => {
  const h = setup();
  try {
    const res = await h.checkout({ items: [{ key: 'CUSTOM_PLAN', includes: ['MENU_CARE', 'SOCIAL_POSTS', 'ACCESSIBILITY_MONITORING'] }], interval: 'month', customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    // $29 + $129 + $39 = $197, 20% off = $157.60 -> $157
    h.makeSub({ id: 'sub_custom', orderId: res.body.order_id, plan: 'CUSTOM_PLAN', amount: 15700, start: '2026-11-06T18:00:00.000Z',
      includes: 'MENU_CARE,SOCIAL_POSTS,ACCESSIBILITY_MONITORING' });
    const done = await h.webhook('checkout.session.completed', { id: h.stripe.sessions.at(-1).id, object: 'checkout.session', mode: 'subscription',
      subscription: 'sub_custom', customer: 'cus_test_1', amount_total: 15700, currency: 'usd', payment_status: 'paid', metadata: { order_id: res.body.order_id } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const row = h.one(`SELECT * FROM subscriptions WHERE provider_subscription_id = 'sub_custom'`);
    assert.equal(row.amount_cents, 15700);
    assert.equal(row.offer_id, 'offer_custom_plan');
    assert.deepEqual(h.rows(`SELECT entitlement_type FROM entitlements WHERE subscription_id = ? AND status = 'ACTIVE' ORDER BY entitlement_type`, row.id).map((e) => e.entitlement_type),
      ['ACCESSIBILITY_MONITORING', 'MENU_CARE', 'SOCIAL_POSTS']);
    const welcome = h.emails.find((e) => e.subject === 'Your own plan is active');
    assert.ok(welcome, h.emails.map((e) => e.subject).join(' | '));
    assert.match(welcome.text, /\$157\/month/);
    assert.match(welcome.text, /Menu Care/);
    assert.doesNotMatch(welcome.html, /Your own plan is active[\s\S]*switch between monthly and annual/);
  } finally { h.restore(); }
});

test('Pro $279 (owner, Nov 8, 2026): 0048 then 0049 leave every bundle with Menu Care; Pro uses the new price; old Pro prices still map', async () => {
  const h = setup();
  try {
    for (const f of ['0039_growth_169.sql', '0048_plans_without_menu_care.sql', '0048_plans_without_menu_care.sql', '0049_plans_include_the_menu.sql', '0049_plans_include_the_menu.sql']) {
      h.env.DB.raw.exec(readFileSync(new URL('./migrations/' + f, import.meta.url), 'utf8'));
    }
    const cat = await (await h.call('/api/catalog')).json();
    const by = (code) => cat.offers.find((o) => o.code === code);
    assert.deepEqual(by('BUNDLE_PRO').prices, { month: 27900, year: 279000 });
    for (const code of ['BUNDLE_STARTER', 'BUNDLE_GROWTH', 'BUNDLE_PRO']) assert.deepEqual(by(code).includes, catalog.bundles[code].includes, code);
    const res = await h.checkout({ items: [{ key: 'BUNDLE_PRO' }], interval: 'month', customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][unit_amount]'), '27900');
    const { planForStripePrice } = await import('./src/subscriptions/plans.js');
    const old = await planForStripePrice({ id: catalog.bundles.BUNDLE_PRO.monthly.price, recurring: { interval: 'month' } }, null, h.env);
    assert.equal(old.offerCode, 'BUNDLE_PRO', 'a subscription on the old $299 price is still Pro');
    assert.ok(old.includes.includes('MENU_CARE'));
  } finally { h.restore(); }
});

test('Growth at $169 (owner, Nov 6, 2026): new checkouts use the new price; subscriptions on the old price still map to Growth', async () => {
  const h = setup();
  try {
    h.env.DB.raw.exec(readFileSync(new URL('./migrations/0039_growth_169.sql', import.meta.url), 'utf8'));
    h.env.DB.raw.exec(readFileSync(new URL('./migrations/0039_growth_169.sql', import.meta.url), 'utf8')); // safe twice
    const res = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], interval: 'month', customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][unit_amount]'), '16900');
    const year = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], interval: 'year', customer: buyer });
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][unit_amount]'), '169000');
    const live = await h.checkout({ items: [{ key: 'BUNDLE_GROWTH' }], interval: 'month', customer: buyer }, true);
    if (live.status === 200) assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price]'), 'price_1UYuSPHw7f6jhUv8FJPdUNRq');
    const cat = await (await h.call('/api/catalog')).json();
    assert.deepEqual(cat.offers.find((o) => o.code === 'BUNDLE_GROWTH').prices, { month: 16900, year: 169000 });
    const { planForStripePrice } = await import('./src/subscriptions/plans.js');
    const old = await planForStripePrice({ id: catalog.bundles.BUNDLE_GROWTH.monthly.price, recurring: { interval: 'month' } }, null, h.env);
    assert.equal(old.offerCode, 'BUNDLE_GROWTH', 'a subscription on the old $179 price is still Growth');
    void year;
  } finally { h.restore(); }
});

test('Plus, Pro and Max (owner, Nov 19, 2026): $149 setup with Plus ($19.99) and Pro ($39), none with Max ($79); Pro and Max unlock MENU_PRO; holiday menus free with any plan; Plus does no work each period', async () => {
  const h = setup();
  try {
    for (const f of ['0059_menu_plus.sql', '0060_four_choices.sql', '0061_menu_pro_name.sql', '0065_plus_pro_max.sql']) h.env.DB.raw.exec(readFileSync(new URL('./migrations/' + f, import.meta.url), 'utf8'));
    h.env.DB.raw.exec(readFileSync(new URL('./migrations/0065_plus_pro_max.sql', import.meta.url), 'utf8')); // safe twice
    const cat = await (await h.call('/api/catalog')).json();
    const by = Object.fromEntries(cat.offers.map((o) => [o.code, o]));
    assert.deepEqual(by.MENU_PLUS.prices, { month: 1999, year: 19990 });
    assert.deepEqual(by.MENU_PRO.prices, { month: 3900, year: 39000 });
    assert.deepEqual(by.BUNDLE_PREMIUM.prices, { month: 7900, year: 79000 });
    assert.equal(by.BUNDLE_PREMIUM.name, 'MΞNU Max');
    assert.equal(by.MENU_PRO.name, 'MΞNU Pro');
    assert.ok(by.BUNDLE_PREMIUM.includes.includes('MENU_PRO'));
    assert.equal(by.ONLINE_MENU_QR.price_cents, 14900);

    // Holiday setup waiver (owner, Nov 20, 2026): through Dec 31, 2026 PT the setup is also free on Plus and Pro.
    const waiverOn = true; // no setup fee on any plan (owner, Dec 28, 2026)
    const plus = await h.checkout({ items: [{ key: 'MENU_PLUS' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer });
    assert.equal(plus.status, 200, JSON.stringify(plus.body));
    let p = h.stripe.sessions.at(-1).params;
    const plusLine = JSON.parse(h.one(`SELECT i.metadata_json FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'ONLINE_MENU_QR'`, plus.body.order_id).metadata_json);
    if (waiverOn) {
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '1999', 'holiday waiver: only Plus is charged');
      assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
      assert.equal(p.get('line_items[1][quantity]'), null);
      assert.equal(plusLine.setup_waived_cents, 14900);
    } else {
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '14900', 'the setup is charged with Plus');
      assert.equal(p.get('line_items[1][price_data][unit_amount]'), '1999');
      assert.equal(p.get('line_items[1][price_data][recurring][interval]'), 'month');
      assert.equal(plusLine.setup_waived_cents, undefined);
    }
    assert.equal(plusLine.plan_hosted, 'MENU_PLUS');

    // Extra pages are still charged during the waiver.
    if (waiverOn) {
      const extra = await h.checkout({ items: [{ key: 'MENU_PLUS' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 5, customer: buyer });
      assert.equal(extra.status, 200, JSON.stringify(extra.body));
      assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][unit_amount]'), '4000', 'two extra pages still charged');
    }

    const pro = await h.checkout({ items: [{ key: 'MENU_PRO' }, { key: 'ONLINE_MENU_QR' }], interval: 'year', menu_pages: 3, customer: buyer });
    assert.equal(pro.status, 200, JSON.stringify(pro.body));
    p = h.stripe.sessions.at(-1).params;
    if (waiverOn) assert.equal(p.get('line_items[0][price_data][unit_amount]'), '39000', 'holiday waiver: only Pro is charged');
    else {
      assert.equal(p.get('line_items[0][price_data][unit_amount]'), '14900', 'the setup is charged with Pro');
      assert.equal(p.get('line_items[1][price_data][unit_amount]'), '39000');
    }

    const max = await h.checkout({ items: [{ key: 'BUNDLE_PREMIUM' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer });
    assert.equal(max.status, 200, JSON.stringify(max.body));
    p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '7900', 'only Max is charged: no setup fee');
    assert.equal(p.get('line_items[1][quantity]'), null);
    assert.equal(JSON.parse(h.one(`SELECT i.metadata_json FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'ONLINE_MENU_QR'`, max.body.order_id).metadata_json).setup_waived_cents, 14900);

    const start = '2026-11-20T18:00:00.000Z';
    const sub = h.makeSub({ id: 'sub_pro', orderId: pro.body.order_id, plan: 'MENU_PRO', amount: 39000, start, interval: 'year' });
    const done = await h.webhook('checkout.session.completed', { id: h.stripe.sessions.at(-2).id, object: 'checkout.session', mode: 'subscription',
      subscription: 'sub_pro', customer: 'cus_test_1', amount_total: 53900, currency: 'usd', payment_status: 'paid', metadata: { order_id: pro.body.order_id } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(h.rows(`SELECT entitlement_type, status FROM entitlements ORDER BY entitlement_type`).map((e) => [e.entitlement_type, e.status]), [['MENU_PLUS', 'ACTIVE'], ['MENU_PRO', 'ACTIVE']]);
    const paid = await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_pro_1', start, end: addMonths(start, 12), amount: 39000 }));
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(h.jobs(h.one(`SELECT id FROM subscriptions WHERE provider_subscription_id = 'sub_pro'`).id).length, 0, 'no period work');
  } finally { h.restore(); }
});

test('menus are free or with MΞNU Plus (owner, Nov 14, 2026): live checkout refuses a regular menu with no plan once Plus is on sale; holiday menus and sandbox are unchanged', async () => {
  const h = setup();
  try {
    h.env.DB.raw.exec(readFileSync(new URL('./migrations/0059_menu_plus.sql', import.meta.url), 'utf8'));
    h.env.DB.raw.prepare(`UPDATE offers SET is_public = 1 WHERE code IN ('ONLINE_MENU_QR', 'MENU_CARE')`).run();
    const alone = await h.checkout({ items: [{ key: 'ONLINE_MENU_QR' }], menu_pages: 3, customer: buyer }, true);
    assert.equal(alone.status, 400);
    assert.match(alone.body.error, /comes with a plan: MΞNU Plus, Pro or Max/);
    assert.equal(h.stripe.sessions.length, 0);
    const withPlus = await h.checkout({ items: [{ key: 'MENU_PLUS' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer }, true);
    assert.equal(withPlus.status, 200, JSON.stringify(withPlus.body));
    const withCare = await h.checkout({ items: [{ key: 'MENU_CARE' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer }, true);
    assert.equal(withCare.status, 200, JSON.stringify(withCare.body));
    const sandbox = await h.checkout({ items: [{ key: 'ONLINE_MENU_QR' }], menu_pages: 3, customer: buyer });
    assert.equal(sandbox.status, 200, 'sandbox self-tests keep the one-time order');
  } finally { h.restore(); }
});

test('four choices (owner, Nov 15, 2026): MΞNU Pro is $79/mo, brings the menu free, grants Plus with Growth\'s services, and the old plans and single services are off sale', async () => {
  const h = setup();
  try {
    for (const m of ['0059_menu_plus.sql', '0060_four_choices.sql']) h.env.DB.raw.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
    const body = await (await h.call('/api/catalog')).json();
    const sale = new Map(body.offers.map((o) => [o.code, o.on_sale]));
    for (const code of ['MENU_PLUS', 'BUNDLE_PREMIUM']) assert.equal(sale.get(code), true, code);
    for (const code of ['BUNDLE_STARTER', 'BUNDLE_GROWTH', 'BUNDLE_PRO', 'MENU_CARE', 'REVIEW_REPLIES', 'GOOGLE_PROFILE_CARE', 'SOCIAL_POSTS', 'ACCESSIBILITY_MONITORING', 'GUEST_APP']) assert.equal(sale.get(code), false, code);
    const done = body.offers.find((o) => o.code === 'BUNDLE_PREMIUM');
    assert.deepEqual(done.prices, { month: 7900, year: 79000 });
    const res = await h.checkout({ items: [{ key: 'BUNDLE_PREMIUM' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(h.stripe.sessions.at(-1).params.get('line_items[0][price_data][unit_amount]'), '7900', 'the menu is free with it, monthly too');
    const start = '2026-11-16T18:00:00.000Z';
    const sub = h.makeSub({ id: 'sub_done', orderId: res.body.order_id, plan: 'BUNDLE_PREMIUM', amount: 7900, start });
    await h.webhook('checkout.session.completed', { id: h.stripe.sessions.at(-1).id, object: 'checkout.session', mode: 'subscription',
      subscription: 'sub_done', customer: 'cus_test_1', amount_total: 7900, currency: 'usd', payment_status: 'paid', metadata: { order_id: res.body.order_id } });
    assert.deepEqual(h.rows(`SELECT entitlement_type FROM entitlements WHERE status = 'ACTIVE' ORDER BY entitlement_type`).map((e) => e.entitlement_type),
      ['ACCESSIBILITY_MONITORING', 'GOOGLE_PROFILE_CARE', 'MENU_CARE', 'MENU_PLUS', 'REVIEW_REPLIES']);
    await h.webhook('invoice.paid', h.invoice(sub, { id: 'in_done_1', start, end: addMonths(start, 1), amount: 7900 }));
    const id = h.one(`SELECT id FROM subscriptions WHERE provider_subscription_id = 'sub_done'`).id;
    assert.deepEqual(h.jobs(id).map((j) => j.plan).sort(), ['ACCESSIBILITY_MONITORING', 'GOOGLE_PROFILE_CARE', 'MENU_CARE', 'REVIEW_REPLIES'], 'the four services each get their month; Plus does no work');
  } finally { h.restore(); }
});

test('holiday push (Nov 17, 2026): a holiday menu is free when the same checkout starts MΞNU Plus, one or both holidays', async () => {
  const h = setup();
  // Holiday menus are on sale only before the holiday: the test runs on a December day before Christmas, whatever today is.
  const realNow = Date.now;
  Date.now = () => Date.parse('2026-12-10T20:00:00Z');
  try {
    h.env.DB.raw.exec(readFileSync(new URL('./migrations/0059_menu_plus.sql', import.meta.url), 'utf8'));
    const holidayMigration = readFileSync(new URL('./migrations/0054_holiday_menu.sql', import.meta.url), 'utf8');
    for (const stmt of holidayMigration.split(/;\s*\n/)) if (/^\s*INSERT/m.test(stmt)) h.env.DB.raw.exec(stmt.replace(/^--.*$/gm, ''));
    const token = 'b'.repeat(36);
    const t = new Date().toISOString();
    h.env.DB.raw.prepare(`INSERT INTO menu_previews (token, request_id, email, business, status, created_at, expires_at, occasion, design) VALUES (?, 'req1', ?, 'Harbor', 'READY', ?, '2999-01-01T00:00:00.000Z', 'christmas', 'evergreen')`).run(token, buyer.email, t);
    const res = await h.checkout({ items: [{ key: 'MENU_PLUS' }, { key: 'HOLIDAY_MENU' }], interval: 'month', holiday_preview: token, holiday_both: true, customer: buyer });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const p = h.stripe.sessions.at(-1).params;
    assert.equal(p.get('line_items[0][price_data][unit_amount]'), '1200', 'only Plus is charged');
    assert.equal(p.get('line_items[1][quantity]'), null, 'the holiday menu is not a Stripe line');
    const line = h.one(`SELECT i.metadata_json, i.line_total_cents FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'HOLIDAY_MENU'`, res.body.order_id);
    const meta = JSON.parse(line.metadata_json);
    assert.equal(meta.holiday_menu.price_cents, 0);
    assert.equal(meta.holiday_menu.waived_reason, 'MΞNU Plus');
    assert.equal(meta.holiday_menu.both_other, 'newyear', 'both holidays still owed, so the second menu is sent later at $0');
    assert.ok(meta.setup_waived_cents > 0, 'the line stays on the order so the menu is made');
  } finally { Date.now = realNow; h.restore(); }
});

// Owner, Dec 25, 2026: a customer who cancels is told when the menu goes offline, by email and on the account page.
async function plusWithMenu(h, { start, code = 'MENU_PLUS', amount = 1999, id = 'sub_c' }) {
  for (const f of ['0009_website_package.sql', '0017_customer_accounts.sql', '0018_menu_hosting_index.sql']) h.env.DB.raw.exec(readFileSync(new URL('./migrations/' + f, import.meta.url), 'utf8'));
  for (const f of ['0059_menu_plus.sql', '0060_four_choices.sql', '0061_menu_pro_name.sql', '0065_plus_pro_max.sql']) h.env.DB.raw.exec(readFileSync(new URL('./migrations/' + f, import.meta.url), 'utf8'));
  const res = await h.checkout({ items: [{ key: code }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 2, customer: buyer });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const sub = h.makeSub({ id, orderId: res.body.order_id, plan: code, amount, start });
  assert.equal((await h.webhook('customer.subscription.created', sub)).status, 200);
  const row = h.one(`SELECT * FROM subscriptions WHERE provider_subscription_id = ?`, id);
  const item = h.one(`SELECT i.id FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = 'ONLINE_MENU_QR'`, res.body.order_id).id;
  const run = (q, ...a) => h.env.DB.raw.prepare(q).run(...a);
  const project = '11111111-1111-4111-8111-111111111111';
  run(`INSERT INTO projects (id, order_id, order_item_id, business_id, customer_id, project_type, status, workflow_key, workflow_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'MENU', 'DELIVERED', 'MENU_QR_V1', 1, ?, ?)`, project, res.body.order_id, item, row.business_id, row.customer_id, start, start);
  run(`INSERT INTO project_inputs (id, project_id, input_key, input_type, status, value_text, created_at, updated_at) VALUES ('pi_c', ?, 'qr_destination', 'URL', 'VALID', 'https://menu-made.com/api/menu/casa-ana-1111', ?, ?)`, project, start, start);
  run(`INSERT INTO assets (id, business_id, customer_id, project_id, asset_type, storage_provider, storage_key, original_filename, mime_type, size_bytes, checksum, status, uploaded_at) VALUES ('a_c', ?, ?, ?, 'DELIVERABLE', 'R2', 'r/c.html', 'c.html', 'text/html', 1, 'x', 'VALID', ?)`, row.business_id, row.customer_id, project, start);
  run(`INSERT INTO deliverables (id, project_id, asset_id, deliverable_type, version, status, customer_visible, delivered_at, created_at) VALUES ('d_c', ?, 'a_c', 'MENU_DRAFT', 1, 'FINAL', 1, ?, ?)`, project, start, start);
  h.emails.length = 0;
  const notices = () => h.emails.filter((e) => /goes offline on/.test(e.subject));
  const account = async () => (await accountSummary(h.env, row.customer_id)).businesses.find((b) => b.id === row.business_id).menu_hosting;
  const link = (e) => new URL(/https:\/\/menu-made\.com\/api\/plan-restart\/\S+/.exec(e.text)[0]);
  return { sub, row, notices, account, link };
}
const { accountSummary } = await import('./src/account/account.js');
const pacific = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });

for (const how of ['cancel_at_period_end', 'cancel_at']) test(`a scheduled cancel (${how}): one email with the offline date and a restart button, the same on the account page; nothing before or after undoing it`, async () => {
  const h = setup();
  try {
    const start = new Date(Date.now() - 5 * 864e5).toISOString();
    const { sub, row, notices, account, link } = await plusWithMenu(h, { start });
    await h.webhook('customer.subscription.updated', sub);
    assert.equal(notices().length, 0, 'an active plan gets no notice');
    assert.equal(await account(), null);
    const end = sub.items.data[0].current_period_end;
    sub[how] = how === 'cancel_at' ? end : true; sub.canceled_at = Math.floor(Date.now() / 1000);
    assert.equal((await h.webhook('customer.subscription.updated', sub)).status, 200);
    await h.webhook('customer.subscription.updated', sub);
    await runDailySubscriptionPass(h.env, { force: true });
    assert.equal(notices().length, 1, 'once');
    const mail = notices()[0], offline = pacific((end + 30 * DAY) * 1000);
    assert.equal(mail.subject, `Casa Ana's online menu goes offline on ${offline}`);
    assert.ok(mail.text.includes(`runs until ${pacific(end * 1000)}`));
    assert.match(mail.html, /Restart my plan/);
    assert.match(mail.html, /color-scheme/);
    const shown = await account();
    assert.deepEqual([shown.status, shown.cancelled, shown.scheduled, pacific(shown.offline_at)], ['ENDING', true, true, offline]);
    // The plan still runs: the button opens the billing page, where the cancel is undone.
    const res = await h.call(link(mail).pathname + link(mail).search);
    assert.equal(res.status, 303);
    assert.match(res.headers.get('location'), new RegExp(`/api/billing-portal/${row.id}\\?t=`));
    assert.equal((await h.call(link(mail).pathname + '?t=bad')).status, 404);
    // Undone: the notice leaves the account page.
    sub[how] = how === 'cancel_at' ? null : false; sub.canceled_at = null;
    await h.webhook('customer.subscription.updated', sub);
    assert.equal(await account(), null);
    assert.equal(notices().length, 1);
  } finally { h.restore(); }
});

test('a scheduled cancel that then ends sends no second email; the button then opens the page that starts a plan for the same menu, Pro included', async () => {
  const h = setup();
  try {
    const start = new Date(Date.now() - 40 * 864e5).toISOString();
    const { sub, notices, account, link } = await plusWithMenu(h, { start, code: 'MENU_PRO', amount: 3900 });
    sub.cancel_at_period_end = true;
    await h.webhook('customer.subscription.updated', sub);
    assert.equal(notices().length, 1);
    sub.status = 'canceled'; sub.ended_at = sub.items.data[0].current_period_end;
    await h.webhook('customer.subscription.deleted', sub);
    assert.equal(notices().length, 1, 'no second email');
    const shown = await account();
    assert.deepEqual([shown.status, shown.scheduled], ['ENDING', false]);
    const res = await h.call(link(notices()[0]).pathname + link(notices()[0]).search);
    assert.match(res.headers.get('location'), /\/api\/menu-hosting\/11111111-1111-4111-8111-111111111111\?t=/);
    const page = await (await h.call(new URL(res.headers.get('location')).pathname + new URL(res.headers.get('location')).search)).text();
    assert.match(page, /MΞNU Pro/);
    assert.match(page, /\$39 a month/);
    assert.match(page, /Without a plan, offline from/);
    assert.doesNotMatch(page, /First year ends/);
    // Choosing Pro there opens a checkout for Pro alone, with no new setup, bound to the same business.
    const to = new URL(res.headers.get('location'));
    const go = await h.call(to.pathname, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ t: to.searchParams.get('t'), interval: 'month', plan: 'MENU_PRO' }).toString() });
    assert.equal(go.status, 303, await go.clone().text());
    assert.match(go.headers.get('location'), /checkout\.stripe\.com/);
    const params = h.stripe.sessions.at(-1).params;
    assert.equal(params.get('line_items[0][price_data][unit_amount]'), '3900');
    assert.equal(params.get('line_items[1][price_data][unit_amount]'), null);
  } finally { h.restore(); }
});

test('a plan that stops at once still sends the notice; another plan covering the menu, or no menu, sends none', async () => {
  const h = setup();
  try {
    const start = new Date(Date.now() - 5 * 864e5).toISOString();
    const { sub, row, notices } = await plusWithMenu(h, { start });
    sub.status = 'canceled'; sub.canceled_at = sub.ended_at = Math.floor(Date.now() / 1000);
    await h.webhook('customer.subscription.deleted', sub);
    assert.equal(notices().length, 1);
    assert.match(notices()[0].text, /plan ended on/);
    assert.equal(notices()[0].subject, `Casa Ana's online menu goes offline on ${pacific((sub.ended_at + 30 * DAY) * 1000)}`);
    assert.ok(row.id);
  } finally { h.restore(); }
  const g = setup();
  try {
    const { sub } = await growthSubscriber(g);
    g.emails.length = 0;
    sub.cancel_at_period_end = true;
    await g.webhook('customer.subscription.updated', sub);
    assert.equal(g.emails.length, 0, 'no menu with us: no menu notice');
  } finally { g.restore(); }
});

// ---- A hosted website in Pro and Max (owner, Dec 29, 2026) ----
const siteSetup = () => {
  const h = setup();
  for (const f of ['0009_website_package.sql', '0036_website_previews.sql', '0047_website_preview_reminder.sql', '0052_prospect_preview_rebuild.sql', '0041_site_files.sql', '0059_menu_plus.sql', '0060_four_choices.sql', '0061_menu_pro_name.sql', '0065_plus_pro_max.sql', '0069_website_in_pro_and_max.sql', '0069_website_in_pro_and_max.sql']) {
    try { h.env.DB.raw.exec(readFileSync(new URL('./migrations/' + f, import.meta.url), 'utf8')); } catch (e) { if (!/already exists|duplicate column/.test(e.message)) throw e; }
  }
  const token = 'b'.repeat(36);
  h.env.DB.raw.prepare(`INSERT INTO website_previews (token, source, business, status, created_at, expires_at) VALUES (?, 'public', 'Casa Ana', 'READY', '2026-12-29T00:00:00.000Z', '2027-12-29T00:00:00.000Z')`).run(token);
  return { h, site_choice: { token, design: 'bistro' } };
};
const lineOf = (h, orderId, code) => { const r = h.one(`SELECT i.unit_price_cents AS cents, i.metadata_json AS m FROM order_items i JOIN offers o ON o.id = i.offer_id WHERE i.order_id = ? AND o.code = ?`, orderId, code); return { cents: r.cents, meta: JSON.parse(r.m || '{}') }; };
const activate = async (h, { id, orderId, plan, amount, interval, sessionId }) => {
  const start = new Date(Date.now() - 864e5).toISOString();
  const sub = h.makeSub({ id, orderId, plan, amount, start, interval });
  const done = await h.webhook('checkout.session.completed', { id: sessionId, object: 'checkout.session', mode: 'subscription', subscription: id, customer: 'cus_test_1', amount_total: amount, currency: 'usd', payment_status: 'paid', metadata: { order_id: orderId } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return { sub, row: h.one(`SELECT * FROM subscriptions WHERE provider_subscription_id = ?`, id) };
};

test('Pro and Max include website hosting; the $299 build is charged monthly and included yearly; Website Care is off sale', async () => {
  const { h, site_choice } = siteSetup();
  try {
    const by = Object.fromEntries((await (await h.call('/api/catalog')).json()).offers.map((o) => [o.code, o]));
    assert.ok(by.MENU_PRO.includes.includes('WEBSITE_CARE') && by.BUNDLE_PREMIUM.includes.includes('WEBSITE_CARE'));
    assert.ok(!by.MENU_PLUS.includes.includes('WEBSITE_CARE'));
    assert.deepEqual([by.MENU_PRO.prices.month, by.BUNDLE_PREMIUM.prices.year], [3900, 79000], 'no price changed');
    assert.equal(by.WEBSITE_CARE.on_sale, false);
    for (const [plan, interval, build] of [['MENU_PRO', 'month', 29900], ['MENU_PRO', 'year', 0], ['BUNDLE_PREMIUM', 'month', 29900], ['BUNDLE_PREMIUM', 'year', 0], ['MENU_PLUS', 'year', 29900]]) {
      const res = await h.checkout({ items: [{ key: plan }, { key: 'SITE_FILES' }], interval, site_choice, customer: buyer });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(lineOf(h, res.body.order_id, 'SITE_FILES').cents, build, `${plan} ${interval}`);
      const p = h.stripe.sessions.at(-1).params;
      assert.equal(p.get('line_items[1][quantity]'), build ? '1' : null, 'an included build is not a Stripe line');
    }
  } finally { h.restore(); }
});

test('Pick your website: the signed link is free once on a yearly plan, $299 on a monthly one, and an email address alone never gets it', async () => {
  const { h, site_choice } = siteSetup();
  try {
    const { siteClaimLink } = await import('./src/subscriptions/site-claim.js');
    const res = await h.checkout({ items: [{ key: 'MENU_PRO' }, { key: 'ONLINE_MENU_QR' }], interval: 'year', menu_pages: 3, customer: buyer });
    const { row } = await activate(h, { id: 'sub_y', orderId: res.body.order_id, plan: 'MENU_PRO', amount: 39000, interval: 'year', sessionId: h.stripe.sessions.at(-1).id });
    const link = await siteClaimLink(h.env, row.id);
    assert.equal(link.free, true);
    const token = new URLSearchParams(new URL(link.url).searchParams.get('then')).get('claim');
    const plain = await h.checkout({ items: [{ key: 'SITE_FILES' }], site_choice, customer: buyer });
    assert.equal(lineOf(h, plain.body.order_id, 'SITE_FILES').cents, 29900, 'the same email without the link');
    assert.equal((await h.checkout({ items: [{ key: 'SITE_FILES' }], site_choice, site_claim: token.slice(0, -3) + 'abc', customer: buyer })).status, 400, 'a changed link');
    const before = h.stripe.sessions.length;
    const free = await h.checkout({ items: [{ key: 'SITE_FILES' }], site_choice, site_claim: token, customer: { ...buyer, business: 'Someone Else' } });
    assert.equal(free.status, 200, JSON.stringify(free.body));
    assert.match(free.body.url, /checkoutsuccess\.html/);
    assert.equal(h.stripe.sessions.length, before, 'nothing to charge, no Stripe page');
    assert.equal(h.one(`SELECT business_id AS b FROM orders WHERE id = ?`, free.body.order_id).b, row.business_id, 'filed under the plan\'s business');
    assert.equal(await siteClaimLink(h.env, row.id), null, 'once');
    const again = await h.checkout({ items: [{ key: 'SITE_FILES' }], site_choice, site_claim: token, customer: buyer });
    assert.equal(lineOf(h, again.body.order_id, 'SITE_FILES').cents, 29900, 'a second website is charged');
  } finally { h.restore(); }
});

test('a hosted website stays online 30 days after its plan ends, also after a move from Pro to Plus, with one email', async () => {
  const { h } = siteSetup();
  try {
    const { siteHostingState } = await import('./src/producers/website-care/hosting.js');
    const res = await h.checkout({ items: [{ key: 'MENU_PRO' }, { key: 'ONLINE_MENU_QR' }], interval: 'month', menu_pages: 3, customer: buyer });
    const { sub, row } = await activate(h, { id: 'sub_m', orderId: res.body.order_id, plan: 'MENU_PRO', amount: 3900, interval: 'month', sessionId: h.stripe.sessions.at(-1).id });
    const t = new Date().toISOString();
    const project = h.one(`SELECT id FROM projects WHERE order_id = ? LIMIT 1`, res.body.order_id).id;
    h.env.DB.raw.prepare(`INSERT INTO website_sites (id, slug, project_id, business_id, customer_id, style, created_at, updated_at) VALUES ('ws', 'casa-ana', ?, ?, ?, 'generator', ?, ?)`).run(project, row.business_id, row.customer_id, t, t);
    assert.equal((await siteHostingState(h.env, row.business_id)).reason, 'covered');
    const plus = h.makeSub({ id: 'sub_m', orderId: res.body.order_id, plan: 'MENU_PLUS', amount: 1999, start: new Date(Date.now() - 864e5).toISOString(), interval: 'month' });
    await h.webhook('customer.subscription.updated', plus);
    await h.webhook('customer.subscription.updated', plus);
    const state = await siteHostingState(h.env, row.business_id);
    assert.deepEqual([state.online, state.reason], [true, 'grace']);
    assert.equal((await siteHostingState(h.env, row.business_id, new Date(Date.now() + 31 * 864e5))).online, false);
    assert.equal(h.rows(`SELECT id FROM communications WHERE template_key = 'plan_site_ending_v1' AND status = 'SENT'`).length, 1, 'one email');
    assert.equal((await siteHostingState(h.env, 'no-plan-business')).online, true, 'a site that never had a plan is left alone');
  } finally { h.restore(); }
});
