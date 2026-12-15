// The sandbox self-test drives a whole Menu + QR order (with extra pages) through the worker's own routes.
// Here it runs against a fake Stripe that behaves like the real one (sessions, browserless confirm,
// signed webhooks back to the worker) and the production catalog rows.
// Run: node --no-warnings --test selftest.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createD1, createR2 } from './test-support/d1.mjs';

const api = {
  ...(await import('./src/worker.js')),
  ...(await import('./src/selftest/menu-qr-selftest.js')),
  ...(await import('./src/producers/menu-qr/page-billing.js')),
};
const WEBHOOK_SECRET = 'whsec_test_placeholder';

function setup({ stripeConfirmFails = false, menu = null } = {}) {
  const DB = createD1();
  const ASSETS = createR2();
  const sql = (q, ...a) => DB.raw.prepare(q).run(...a);
  const t = new Date().toISOString();
  // Production catalog rows (Oct 25, 2026), with requires_approval=1 as set by migration 0002_menu_qr_routing.sql.
  sql(`INSERT INTO offers (id, created_at, updated_at, code, name, category, status, billing_type, fulfillment_type, requires_approval, requires_assets, default_workflow_key, public_slug, description, sort_order, is_public, is_featured, cta_text)
       VALUES ('offer_online_menu_qr', ?, ?, 'ONLINE_MENU_QR', 'Online Menu + QR', 'MENU', 'ACTIVE', 'ONE_TIME', 'DIGITAL', 1, 1, 'MENU_QR_V1', 'online-menu-qr', 'Online menu and QR service', 1, 1, 0, 'Get Started')`, t, t);
  sql(`INSERT INTO offer_versions (id, offer_id, version_number, created_at, effective_from, status, price_cents, currency, scope_json, stripe_price_id)
       VALUES ('offerv1_online_menu_qr', 'offer_online_menu_qr', 1, ?, ?, 'ACTIVE', 14900, 'USD', '{"service":"online_menu_qr"}', 'price_1UecyPHw7f6jhUv82srJTeI9')`, t, t);
  sql(`INSERT INTO workflow_definitions (id, workflow_key, version, status, steps_json, created_at, updated_at) VALUES ('wd', 'MENU_QR_V1', 1, 'ACTIVE', ?, ?, ?)`,
    JSON.stringify([{ key: 'PREPARE_INPUTS', order: 10 }, { key: 'GENERATE_MENU_DRAFT', order: 20 }, { key: 'GENERATE_QR', order: 30 }, { key: 'QUALITY_CHECK', order: 40 }, { key: 'PACKAGE_DELIVERABLES', order: 50 }]), t, t);

  const emails = [];
  const sessions = new Map();
  const webhooks = [];
  const stripeLog = [];
  const stripe = async (url, init) => {
    const u = new URL(url);
    const method = init.method || 'GET';
    stripeLog.push(`${method} ${u.pathname}`);
    assert.equal(init.headers.Authorization, 'Bearer sk_test_placeholder', 'only the test key is ever used');
    const params = new URLSearchParams(init.body || '');
    let m;
    if (method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      const id = `cs_test_${sessions.size + 1}`;
      let total = 0;
      for (let i = 0; params.has(`line_items[${i}][quantity]`); i++) {
        total += Number(params.get(`line_items[${i}][price_data][unit_amount]`)) * Number(params.get(`line_items[${i}][quantity]`));
      }
      const metadata = {};
      for (const [k, v] of params) { const mk = /^metadata\[(.+)\]$/.exec(k); if (mk) metadata[mk[1]] = v; }
      const session = { id, object: 'checkout.session', livemode: false, url: `https://checkout.stripe.com/c/pay/${id}`, amount_total: total,
        payment_status: 'unpaid', status: 'open', metadata, customer_email: params.get('customer_email'), payment_intent: null,
        expires_at: Math.floor(Date.now() / 1000) + 86400 };
      sessions.set(id, session);
      return Response.json(session);
    }
    if (method === 'GET' && (m = /^\/v1\/checkout\/sessions\/(.+)$/.exec(u.pathname))) return Response.json(sessions.get(m[1]));
    if (method === 'GET' && (m = /^\/v1\/payment_pages\/([^/]+)$/.exec(u.pathname))) return Response.json({ total_summary: { due: sessions.get(m[1]).amount_total } });
    if (method === 'POST' && u.pathname === '/v1/payment_methods') {
      assert.equal(params.get('card[token]'), 'tok_visa');
      return Response.json({ id: 'pm_test_visa' });
    }
    if (method === 'POST' && (m = /^\/v1\/payment_pages\/([^/]+)\/confirm$/.exec(u.pathname))) {
      const session = sessions.get(m[1]);
      if (stripeConfirmFails) return Response.json({ error: { message: 'Your card was declined.' } }, { status: 402 });
      assert.equal(Number(params.get('expected_amount')), session.amount_total);
      Object.assign(session, { payment_status: 'paid', status: 'complete', payment_intent: `pi_${session.id}` });
      webhooks.push({ id: `evt_${session.id}`, type: 'checkout.session.completed', data: { object: { ...session } } });
      return Response.json({ status: 'complete' });
    }
    throw new Error(`Unexpected Stripe call ${method} ${u.pathname}`);
  };
  const fetch = async (url, init = {}) => {
    const target = String(url);
    if (target.startsWith('https://api.stripe.com/')) return stripe(target, init);
    if (target === 'https://api.resend.com/emails') {
      emails.push(JSON.parse(init.body));
      return Response.json({ id: `email-${emails.length}` });
    }
    if (target === 'https://api.anthropic.com/v1/messages') {
      const body = JSON.parse(init.body);
      assert.equal(body.messages[0].content[0].type, 'document');
      return Response.json({ model: body.model, usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'tool_use', name: 'record_menu', input: menu || {
        sections: [{ name: 'Pizza', items: [{ name: 'Margherita Pizza', description: '', price: '$15' }, { name: 'Funghi Pizza', description: '', price: '$16' }] },
          { name: 'Desserts', items: [{ name: 'Tiramisu', description: '', price: '$9' }] }], notes: '', unreadable: '' } }] });
    }
    throw new Error(`Unexpected fetch ${target}`);
  };
  const env = {
    DB, ASSETS,
    PRODUCTION_RUNNER_SECRET: 'test-runner-secret',
    RESEND_API_KEY: 're_test_placeholder',
    ANTHROPIC_API_KEY: 'sk-ant-test-placeholder',
    STRIPE_SECRET_KEY: 'sk_live_must_not_be_used',
    STRIPE_SECRET_KEY_TEST: 'sk_test_placeholder',
    STRIPE_WEBHOOK_SECRET_TEST: WEBHOOK_SECRET,
    AUTOMATION_START_AT: '2000-01-01T00:00:00.000Z',
  };
  const row = (q, ...a) => { const r = DB.raw.prepare(q).get(...a); return r ? { ...r } : null; };
  const rows = (q, ...a) => DB.raw.prepare(q).all(...a).map(r => ({ ...r }));

  // Stripe delivers queued webhooks to the worker, signed with the test-mode secret.
  async function deliverWebhooks() {
    while (webhooks.length) {
      const event = webhooks.shift();
      const payload = JSON.stringify(event);
      const ts = Math.floor(Date.now() / 1000);
      const v1 = createHmac('sha256', WEBHOOK_SECRET).update(`${ts}.${payload}`).digest('hex');
      const res = await api.default.fetch(new Request('https://menu-made.com/api/stripe-webhook', {
        method: 'POST', headers: { 'Stripe-Signature': `t=${ts},v1=${v1}`, 'Content-Type': 'application/json' }, body: payload }), env, { waitUntil() {} });
      assert.equal(res.status, 200, await res.clone().text());
    }
  }
  // One cron tick of the worker, with every waitUntil awaited.
  async function tick() {
    const pending = [];
    const ctx = { waitUntil: (p) => pending.push(p) };
    await api.default.scheduled({ cron: '*/5 * * * *' }, env, ctx);
    while (pending.length) await pending.shift();
  }
  const request = (kind = 'MENU_QR_EXTRA_PAGES') => sql(`INSERT INTO self_tests (id, kind, status, requested_by, created_at, updated_at) VALUES ('st1', ?, 'REQUESTED', 'test', ?, ?)`, kind, new Date().toISOString(), new Date().toISOString());
  return { env, DB, ASSETS, emails, sessions, stripeLog, fetch, row, rows, sql, tick, deliverWebhooks, request };
}

async function withFetch(fake, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = original; }
}

test('the generated self-test menu is a real 5-page PDF', async () => {
  assert.equal(await api.countPdfPages(api.buildMenuPdf()), 5);
});

test('self-test walks a 3-page order with a 5-page menu through payment, extra pages, approval and delivery', async () => {
  const f = setup();
  await withFetch(f.fetch, async () => {
    f.request();
    let result;
    for (let i = 0; i < 12; i++) {
      await f.tick();
      await f.deliverWebhooks();
      result = f.row(`SELECT * FROM self_tests WHERE id = 'st1'`);
      if (['PASSED', 'FAILED'].includes(result.status)) break;
    }
    assert.equal(result.status, 'PASSED', `${result.stage}: ${result.error}\n${result.log_json}`);
    const log = JSON.parse(result.log_json).map(l => l.note);
    assert.match(log[0], /placed for 3 pages \(\$144\) with a 5-page menu/);
    assert.ok(log.some(l => /Page check found 5 pages; buyer emailed for \$40/.test(l)));
    assert.ok(log.some(l => /2 extra pages paid/.test(l)));
    assert.ok(log.some(l => /hosted menu page is live/.test(l)));

    // Two real Stripe test payments: the $144 order and the $40 balance.
    assert.deepEqual([...f.sessions.values()].map(s => [s.amount_total, s.payment_status]), [[14900, 'paid'], [4000, 'paid']]);
    // Every email went to the self-test inbox; nothing to the owner, no internal BCC.
    assert.ok(f.emails.length >= 3);
    for (const email of f.emails) {
      assert.deepEqual(email.to, ['delivered@resend.dev'], email.subject);
      assert.equal(email.bcc, undefined);
    }
    const order = f.row(`SELECT status, payment_status FROM orders WHERE id = ?`, result.order_id);
    assert.equal(order.payment_status, 'PAID');
    assert.equal(f.row(`SELECT status FROM projects WHERE id = ?`, result.project_id).status, 'DELIVERED');

    // Finished tests stay finished.
    await f.tick();
    assert.equal(f.row(`SELECT status FROM self_tests WHERE id = 'st1'`).status, 'PASSED');
  });
});

test('a failing step marks the self-test FAILED and alerts the owner once', async () => {
  const f = setup({ stripeConfirmFails: true });
  await withFetch(f.fetch, async () => {
    f.request();
    await f.tick();
    await f.tick();
    const result = f.row(`SELECT * FROM self_tests WHERE id = 'st1'`);
    assert.equal(result.status, 'FAILED');
    assert.match(result.error, /declined/);
    const alerts = f.emails.filter(e => e.subject === 'Menu + QR self-test failed');
    assert.equal(alerts.length, 1);
    assert.deepEqual(alerts[0].to, ['info@menu-made.com']);
  });
});

test('a daily self-test is scheduled at 8am Pacific, at most once a day', async () => {
  const f = setup();
  const at = (h) => new Date(Date.UTC(2026, 9, 26, h, 2));
  await api.maybeScheduleDaily(f.env, at(14));
  assert.equal(f.rows(`SELECT id FROM self_tests`).length, 0);
  await api.maybeScheduleDaily(f.env, at(15));
  await api.maybeScheduleDaily(f.env, at(15));
  const created = f.rows(`SELECT requested_by, status FROM self_tests`);
  assert.deepEqual(created, [{ requested_by: 'daily', status: 'REQUESTED' }]);
});

test('the deployed worker keeps the weekly self-test schedule on (SELFTEST_SCHEDULE), and nothing else schedules them', async () => {
  const { readFileSync } = await import('node:fs');
  const config = readFileSync(new URL('./wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(config, /"SELFTEST_SCHEDULE":\s*"on"/, 'weekly, Mondays (owner, Dec 14, 2026: reduce the daily self-tests); without it every self-test silently stops in production');
  const { dailyClock } = await import('./src/selftest/daily-clock.js');
  assert.equal(dailyClock({}), null);
  // Weekly since Nov 19, 2026 (the self-tests were using up the Anthropic credit): Mondays UTC only.
  assert.ok(dailyClock({ SELFTEST_SCHEDULE: 'on' }, new Date('2026-11-23T18:00:00Z')) instanceof Date, 'Monday');
  assert.equal(dailyClock({ SELFTEST_SCHEDULE: 'on' }, new Date('2026-11-24T18:00:00Z')), null, 'Tuesday');
  assert.ok(dailyClock({ SELFTEST_SCHEDULE: 'daily' }, new Date('2026-11-24T18:00:00Z')) instanceof Date, 'daily brings back every day');
});

// ---------- Holiday Menu (HOLIDAY_MENU_RUN) ----------

const HOLIDAY_READ = { sections: [{ name: 'Holiday Dinner', items: [{ name: 'Prime Rib', description: '', price: '$48' }, { name: 'Roast Turkey', description: '', price: '$36' }, { name: 'Butternut Ravioli', description: '', price: '$28' }] },
  { name: 'Holiday Desserts', items: [{ name: 'Gingerbread Cake', description: '', price: '$11' }, { name: 'Peppermint Sundae', description: '', price: '$9' }, { name: 'Eggnog Custard', description: '', price: '$10' }] }], notes: '', unreadable: '' };

function holidaySetup(t, now, options = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
  const f = setup({ menu: HOLIDAY_READ, ...options });
  const migration = readFileSync(new URL('./migrations/0054_holiday_menu.sql', import.meta.url), 'utf8');
  for (const stmt of migration.split(/;\s*\n/)) if (/^\s*INSERT/m.test(stmt)) f.DB.raw.exec(stmt.replace(/^--.*$/gm, ''));
  const run = async () => {
    let result;
    for (let i = 0; i < 12; i++) {
      await f.tick();
      await f.deliverWebhooks();
      result = f.row(`SELECT * FROM self_tests WHERE id = 'st1'`);
      if (['PASSED', 'FAILED'].includes(result.status)) break;
    }
    return result;
  };
  return { ...f, run };
}

const BOTH_TODAY = 6900; // the test clock is Nov 20: early bird, $39 + $30 (Nov 17, 2026)
test('holiday self-test: both holidays at $89, quality checks at delivery, the second menu completes at $0 with no Stripe page; a first-time buyer again the next day', async (t) => {
  const f = holidaySetup(t, '2026-11-20T19:35:00.000Z');
  await withFetch(f.fetch, async () => {
    f.request('HOLIDAY_MENU_RUN');
    const result = await f.run();
    assert.equal(result.status, 'PASSED', `${result.stage}: ${result.error}\n${result.log_json}`);
    const log = JSON.parse(result.log_json).map(l => l.note).filter(Boolean);
    assert.match(log[0], /Christmas preview opened with 6 holiday designs; Silent Night chosen; order .* placed at \$69 for both holidays/);
    assert.ok(log.some(l => /project carries the holiday \(ends 2026-12-26\)/.test(l)));
    const delivered = log.find(l => /^Delivered to the buyer/.test(l));
    assert.match(delivered, /live at \/api\/menu\/holiday-self-test-cafe-christmas-[0-9a-f]{8} in Silent Night through 2026-12-26/);
    assert.match(delivered, /all 6 items and prices on the page, QR code points at it, print PDF, tri-fold, table tent and TV screen open; preview removed/);
    assert.ok(log.some(l => /"Send your New Year's Eve menu" email sent; its preview says already paid; order .* completed at \$0 with no Stripe page/.test(l)), log.join('\n'));
    assert.match(log.at(-1), /New Year's Eve project started with its menu attached, then cancelled; second preview removed/);
    assert.deepEqual([...f.sessions.values()].map(s => [s.amount_total, s.payment_status]), [[BOTH_TODAY, 'paid']], 'one test payment: the second menu opens no Stripe page');
    for (const email of f.emails) assert.deepEqual(email.to, ['delivered@resend.dev'], email.subject);
    assert.ok(f.emails.some(e => /Your New Year's Eve menu is included/.test(e.subject)));
    assert.equal(f.row(`SELECT status FROM projects WHERE id = ?`, result.project_id).status, 'DELIVERED');
    const second = f.row(`SELECT o.status, o.payment_status, o.total_cents, o.stripe_checkout_session_id AS session FROM orders o WHERE o.id = ?`, JSON.parse(result.state_json).second_order_id);
    assert.deepEqual([second.status, second.payment_status, second.total_cents], ['CANCELLED', 'PAID', 0]);
    assert.match(second.session, /^cs_test_prepaid[0-9a-f]{32}$/);
    assert.equal(f.rows(`SELECT token FROM menu_previews`).length, 0, 'the test previews never count as real ones');
    assert.deepEqual([...f.ASSETS.objects.keys()].filter((k) => k.startsWith('menu-previews/')), []);

    // The next day the earlier test orders are retired, so the inbox buys both again instead of paying $30.
    f.sql(`DELETE FROM self_tests`);
    t.mock.timers.setTime(Date.parse('2026-11-21T19:35:00.000Z'));
    f.request('HOLIDAY_MENU_RUN');
    const next = await f.run();
    assert.equal(next.status, 'PASSED', `${next.stage}: ${next.error}`);
    assert.equal([...f.sessions.values()].at(-1).amount_total, BOTH_TODAY);
    assert.equal(f.rows(`SELECT id FROM orders WHERE payment_status = 'REFUNDED'`).length, 2, "yesterday's two test orders no longer count as paid");
  });
});

test('holiday self-test: a menu page missing an item fails the quality check', async (t) => {
  const f = holidaySetup(t, '2026-11-20T19:35:00.000Z', { menu: { ...HOLIDAY_READ, sections: [HOLIDAY_READ.sections[0]] } });
  await withFetch(f.fetch, async () => {
    f.request('HOLIDAY_MENU_RUN');
    const result = await f.run();
    assert.equal(result.status, 'FAILED', result.log_json);
    assert.match(result.error, /The live menu is missing 3 of 6 items or prices from the uploaded menu: Gingerbread Cake \$11, Peppermint Sundae \$9, Eggnog Custard \$10/);
  });
});

test('holiday self-test: after Christmas it buys a New Year\'s Eve menu; after Dec 31 it passes once checkout refuses', async (t) => {
  const f = holidaySetup(t, '2026-12-27T19:35:00.000Z');
  await withFetch(f.fetch, async () => {
    f.request('HOLIDAY_MENU_RUN');
    const nye = await f.run();
    assert.equal(nye.status, 'PASSED', `${nye.stage}: ${nye.error}\n${nye.log_json}`);
    assert.match(JSON.parse(nye.log_json).at(-1).note, /holiday-self-test-cafe-new-years-eve-[0-9a-f]{8} in Confetti through 2027-01-01/);
    f.sql(`DELETE FROM self_tests`);
    t.mock.timers.setTime(Date.parse('2027-01-02T19:35:00.000Z'));
    f.request('HOLIDAY_MENU_RUN');
    await f.tick();
    const off = f.row(`SELECT * FROM self_tests WHERE id = 'st1'`);
    assert.equal(off.status, 'PASSED', off.error);
    assert.match(JSON.parse(off.log_json)[0].note, /finished for this season; checkout refuses one/);
    assert.equal(f.sessions.size, 1, 'no checkout opened out of season');
  });
});

test('holiday self-test: a failure cancels the test order, removes the preview and alerts the owner once', async (t) => {
  const f = holidaySetup(t, '2026-11-20T19:35:00.000Z', { stripeConfirmFails: true });
  await withFetch(f.fetch, async () => {
    f.request('HOLIDAY_MENU_RUN');
    await f.tick();
    await f.tick();
    const result = f.row(`SELECT * FROM self_tests WHERE id = 'st1'`);
    assert.equal(result.status, 'FAILED');
    assert.match(result.error, /declined/);
    assert.ok(result.order_id, 'the failed run remembers its order');
    assert.equal(f.row(`SELECT status FROM orders WHERE id = ?`, result.order_id).status, 'CANCELLED');
    assert.equal(f.rows(`SELECT token FROM menu_previews`).length, 0);
    const alerts = f.emails.filter(e => e.subject === 'Holiday Menu self-test failed');
    assert.equal(alerts.length, 1);
    assert.deepEqual(alerts[0].to, ['info@menu-made.com']);
  });
});

test('holiday self-test is scheduled daily at 11:30am Pacific, once', async () => {
  const holiday = await import('./src/selftest/holiday-menu-selftest.js');
  const f = setup();
  const at = (h, m) => new Date(Date.UTC(2026, 10, 10, h, m));
  await holiday.maybeScheduleDaily(f.env, at(19, 25));
  await holiday.maybeScheduleDaily(f.env, at(19, 50));
  assert.equal(f.rows(`SELECT id FROM self_tests`).length, 0);
  await holiday.maybeScheduleDaily(f.env, at(19, 30));
  await holiday.maybeScheduleDaily(f.env, at(19, 35));
  assert.deepEqual(f.rows(`SELECT kind, requested_by FROM self_tests`), [{ kind: 'HOLIDAY_MENU_RUN', requested_by: 'daily' }]);
  assert.equal(holiday.occasionOnSale(Date.parse('2026-12-25T20:00:00-08:00')), 'christmas');
  assert.equal(holiday.occasionOnSale(Date.parse('2026-12-26T08:00:00-08:00')), 'newyear');
  assert.equal(holiday.occasionOnSale(Date.parse('2027-01-01T08:00:00-08:00')), null);
});
