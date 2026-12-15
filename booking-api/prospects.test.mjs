// Marketing (Nov 1, 2026): the weekly prospect finder posts its rows over the workflow's OIDC token; rows are cleaned,
// existing clients are dropped, and a re-found business keeps its outreach status.
// Run: node --no-warnings --test booking-api/prospects.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './test-support/d1.mjs';

const { default: worker } = await import('./src/worker.js');
const { prospectRow } = await import('./src/marketing/prospects.js');

const CAFE = { id: 'node/101', name: 'Sample Cafe', kind: 'cafe', city: 'San Francisco', website: 'https://samplecafe.example/', email: 'Hello@SampleCafe.example',
  email_source: 'mailto', gaps: ['menu_pdf', 'no_tap_to_call', 'made_up'], menu_url: 'https://samplecafe.example/menu.pdf', offer_code: 'ONLINE_MENU_QR', score: 7 };

async function setup() {
  const env = { DB: createD1() };
  const b64u = (v) => Buffer.from(v).toString('base64url');
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const kid = `kid-prospects-${crypto.randomUUID()}`;
  env.RENDER_OIDC_FETCH = async () => Response.json({ keys: [{ ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'RS256', use: 'sig' }] });
  const now = Math.floor(Date.now() / 1000);
  const good = { iss: 'https://token.actions.githubusercontent.com', aud: 'menu-made-prospects', exp: now + 300, nbf: now - 5, repository: 'JPBattaglia/MENU', ref: 'refs/heads/master',
    job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospects.yml@refs/heads/master', event_name: 'schedule' };
  const sign = async (claims) => { const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })); const b = b64u(JSON.stringify(claims));
    return `${h}.${b}.${b64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${h}.${b}`))))}`; };
  const post = async (body, claims = good) => worker.fetch(new Request('https://menu-made.com/api/system/prospects', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await sign(claims)}` }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  const rows = () => env.DB.raw.prepare(`SELECT * FROM prospects ORDER BY id`).all().map((r) => ({ ...r }));
  return { env, post, rows, good, sign };
}

test('rows are cleaned: unknown gaps dropped, email lowercased, clients and bad ids refused', () => {
  const row = prospectRow(CAFE);
  assert.equal(row.email, 'hello@samplecafe.example');
  assert.deepEqual(JSON.parse(row.gaps_json), ['menu_pdf', 'no_tap_to_call']);
  assert.equal(prospectRow({ ...CAFE, website: 'https://www.myhappydonut.com/' }), null, 'existing clients are never prospected');
  assert.equal(prospectRow({ ...CAFE, id: 'x/1' }), null);
  assert.equal(prospectRow({ ...CAFE, email: 'not an email' }).email, null);
  assert.equal(prospectRow({ ...CAFE, offer_code: 'BUNDLE_PRO' }).offer_code, null);
});

test('the workflow stores new prospects, and a re-found business keeps its outreach status and email', async () => {
  const f = await setup();
  let res = await f.post({ run_id: '1', prospects: [CAFE, { ...CAFE, id: 'node/102', name: 'Second Spot', email: null }, { id: 'bad' }] });
  assert.deepEqual(await res.json(), { ok: true, stored: 2, rejected: 1 });
  assert.equal(f.rows()[0].status, 'NEW');
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'SENT' WHERE id = 'node/101'`).run();
  res = await f.post({ run_id: '2', prospects: [{ ...CAFE, email: null, score: 4, gaps: ['menu_image'] }] });
  assert.equal(res.status, 200);
  const row = f.rows()[0];
  assert.equal(row.status, 'SENT', 'outreach status survives a re-run');
  assert.equal(row.email, 'hello@samplecafe.example', 'a known email is kept when the new run found none');
  assert.equal(row.score, 4); assert.equal(row.gaps_json, '["menu_image"]');
});

test('only the prospects workflow on master may post', async () => {
  const f = await setup();
  for (const claims of [{ ...f.good, aud: 'menu-made-site-check' }, { ...f.good, ref: 'refs/heads/other' },
    { ...f.good, job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/site-check.yml@refs/heads/master' }, { ...f.good, event_name: 'push' }]) {
    const res = await f.post({ prospects: [CAFE] }, claims);
    assert.equal(res.status, 403);
  }
  const res = await worker.fetch(new Request('https://menu-made.com/api/system/prospects', { method: 'POST', body: '{}' }), f.env, { waitUntil() {} });
  assert.equal(res.status, 401);
  assert.equal(f.rows().length, 0);
});

test('the drafts job gets the best NEW prospects with an email, one per address, and moves them through outreach statuses', async () => {
  const f = await setup();
  await f.post({ prospects: [CAFE, { ...CAFE, id: 'node/102', name: 'Same Owner', score: 9 }, { ...CAFE, id: 'node/103', name: 'No Email', email: null, score: 20 },
    { ...CAFE, id: 'node/104', name: 'Other Spot', email: 'owner@other.example', score: 3 }] });
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const call = async (path, body, claims = drafts) => {
    const req = new Request(`https://menu-made.com/api/system/prospects/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(claims)}` }, body: JSON.stringify(body) });
    return worker.fetch(req, f.env, { waitUntil() {} });
  };
  assert.equal((await call('batch', { limit: 25 }, f.good)).status, 403, 'the finder job may not take batches');
  let batch = (await (await call('batch', { limit: 25 })).json()).prospects;
  assert.deepEqual(batch.map((p) => p.id), ['node/102', 'node/104'], 'best first, one per email, none without an email');
  let res = await (await call('status', { updates: [{ id: 'node/102', status: 'DRAFTED' }, { id: 'node/104', status: 'BOGUS' }] })).json();
  assert.equal(res.changed, 1);
  batch = (await (await call('batch', { limit: 25 })).json()).prospects;
  assert.deepEqual(batch.map((p) => p.id), ['node/104'], 'an address already drafted is never offered again, even under another listing');
  res = await (await call('status', { updates: [{ email: 'hello@samplecafe.example', status: 'OPTED_OUT' }] })).json();
  assert.equal(res.changed, 2, 'an opt-out covers every listing with that address');
  const rows = Object.fromEntries(f.rows().map((r) => [r.id, r]));
  assert.equal(rows['node/102'].status, 'OPTED_OUT'); assert.ok(rows['node/102'].drafted_at);
  res = await (await call('status', { updates: [{ id: 'node/102', status: 'SENT' }] })).json();
  assert.equal(res.changed, 0, 'an opted-out prospect never goes back');
});

test('menu-file prospects (they get their own menu preview) come before higher-scored prospects for other offers', async () => {
  const f = await setup();
  await f.post({ prospects: [{ ...CAFE, score: 2 }, { ...CAFE, id: 'node/106', name: 'Slow Site', email: 'x@slow.example', gaps: ['no_tap_to_call'], menu_url: null, offer_code: 'CONVERSION_FIX', score: 60 }] });
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/batch', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` }, body: JSON.stringify({ limit: 25 }) });
  const batch = (await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).prospects;
  assert.deepEqual(batch.map((p) => p.id), [CAFE.id, 'node/106']);
});

test('browser-confirmed gaps replace the finder guesses; failed checks are skipped', async () => {
  const f = await setup();
  await f.post({ prospects: [CAFE, { ...CAFE, id: 'node/105', email: 'b@other.example' }] });
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` },
    body: JSON.stringify({ updates: [{ id: 'node/101', status: 'NEW', gaps: ['no_tap_to_call'], offer_code: 'CONVERSION_FIX' }, { id: 'node/105', status: 'SKIPPED' }, { id: 'node/101', status: 'NEW' }] }) });
  assert.equal((await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).changed, 2);
  const rows = Object.fromEntries(f.rows().map((r) => [r.id, r]));
  assert.equal(rows['node/101'].gaps_json, '["no_tap_to_call"]'); assert.equal(rows['node/101'].offer_code, 'CONVERSION_FIX'); assert.match(rows['node/101'].notes, /browser-checked/);
  assert.equal(rows['node/105'].status, 'SKIPPED');
});

test('auto-send warm-up: 3 a day for the first week of business days, rising to 50, counted from the first auto-send', async () => {
  const { businessDays, sendCap, sendPlan } = await import('./src/marketing/prospects.js');
  assert.equal(businessDays('2026-11-06', '2026-11-06'), 1);
  assert.equal(businessDays('2026-11-06', '2026-11-09'), 2, 'Fri to Mon skips the weekend');
  assert.deepEqual([1, 5, 6, 7, 8, 9, 10, 11, 12, 40].map(sendCap), [3, 3, 10, 10, 15, 15, 15, 15, 15, 15]);
  const f = await setup();
  const now = Date.parse('2026-11-10T18:00:00Z'); // Tue 10 am PT
  let plan = await sendPlan(f.env, now);
  assert.deepEqual(plan, { day: 1, cap: 3, sent_today: 0, left: 3, warmup_done: false });
  await f.post({ prospects: [CAFE, { ...CAFE, id: 'node/107', email: 'z@z.example' }] });
  f.env.DB.raw.prepare(`UPDATE prospects SET status='SENT', sent_via='getmenumade', sent_at=? WHERE id=?`).run('2026-11-06T17:00:00Z', CAFE.id);
  f.env.DB.raw.prepare(`UPDATE prospects SET status='SENT', sent_via='getmenumade', sent_at=? WHERE id='node/107'`).run('2026-11-10T17:30:00Z');
  plan = await sendPlan(f.env, now);
  assert.deepEqual(plan, { day: 3, cap: 3, sent_today: 1, left: 2, warmup_done: false });
  plan = await sendPlan(f.env, Date.parse('2026-12-01T18:00:00Z'));
  assert.equal(plan.warmup_done, true); assert.equal(plan.cap, 15);
});

test('auto-send brake: more than 5% of the last 14 days bouncing (20+ sent) holds the day at 10', async () => {
  const { sendPlan } = await import('./src/marketing/prospects.js');
  const f = await setup();
  const now = Date.parse('2026-12-01T18:00:00Z');
  const rows = Array.from({ length: 22 }, (_, i) => ({ ...CAFE, id: `node/9${String(i).padStart(2, '0')}`, email: `b${i}@b.example` }));
  await f.post({ prospects: rows });
  f.env.DB.raw.prepare(`UPDATE prospects SET status='SENT', sent_via='getmenumade', sent_at=?`).run('2026-11-25T17:00:00Z');
  f.env.DB.raw.prepare(`UPDATE prospects SET sent_at=? WHERE id='node/900'`).run('2026-11-06T17:00:00Z'); // first auto-send: warm-up long over
  let plan = await sendPlan(f.env, now);
  assert.equal(plan.cap, 15); assert.equal(plan.brake, undefined, 'no bounces, no brake');
  f.env.DB.raw.prepare(`UPDATE prospects SET status='BOUNCED' WHERE id='node/901'`).run();
  assert.equal((await sendPlan(f.env, now)).cap, 15, '1 of 21 (under 5%) is not over the line');
  f.env.DB.raw.prepare(`UPDATE prospects SET status='BOUNCED' WHERE id='node/902'`).run();
  plan = await sendPlan(f.env, now);
  assert.equal(plan.cap, 10); assert.match(plan.brake, /^2 of the last 21 auto-sends bounced$/);
});

test('the email batch takes one business per city in turn, after new openings and menu-file prospects', async () => {
  const f = await setup();
  const sf = (n, extra = {}) => ({ ...CAFE, id: `node/8${n}`, email: `sf${n}@x.example`, city: 'San Francisco', score: 20 - n, ...extra });
  await f.post({ prospects: [sf(1), sf(2), sf(3), { ...sf(4), city: 'Los Angeles', email: 'la@x.example', score: 1 }, { ...sf(5), city: 'Seattle', email: 'sea@x.example', score: 0 }] });
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/batch', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` }, body: JSON.stringify({ limit: 4 }) });
  const batch = (await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).prospects;
  assert.deepEqual(batch.map((p) => p.city), ['San Francisco', 'Los Angeles', 'Seattle', 'San Francisco']);
  assert.equal(batch[0].t_open, undefined, 'internal ranking columns stay out of the answer');
});

test('a SENT update from the auto-sender is marked sent_via getmenumade', async () => {
  const f = await setup();
  await f.post({ prospects: [CAFE] });
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` },
    body: JSON.stringify({ updates: [{ id: CAFE.id, status: 'SENT', via: 'getmenumade', sent_at: new Date(Date.now() - 60000).toISOString() }] }) });
  assert.equal((await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).changed, 1);
  const row = f.env.DB.raw.prepare(`SELECT status, sent_via, sent_at FROM prospects`).get();
  assert.equal(row.status, 'SENT'); assert.equal(row.sent_via, 'getmenumade'); assert.ok(row.sent_at);
});

// ---------- New openings (owner, Nov 8, 2026) ----------
const { handleProspectLookup } = await import('./src/marketing/prospects.js');
const recent = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

test('new openings from the city registry are stored with their opening date and go first in the email batch', async () => {
  const f = await setup();
  const opened = { id: 'sf/1234567-01-001', name: 'Fresh Noodle Bar', city: 'San Francisco', address: '500 Kearny St', email: 'hi@freshnoodle.example',
    gaps: ['no_website'], offer_code: 'WEBSITE_PACKAGE', score: 9, opened_on: recent(10) };
  const old = { ...opened, id: 'sf/old-1', name: 'Old Opening', email: 'old@x.example', opened_on: recent(400) };
  const res = await f.post({ run_id: '1', prospects: [CAFE, opened, old, { ...opened, id: 'sf/bad id!' }] });
  assert.deepEqual(await res.json(), { ok: true, stored: 3, rejected: 1 });
  const row = f.rows().find((r) => r.id === opened.id);
  assert.equal(row.source, 'sf_registry'); assert.equal(row.opened_on, opened.opened_on);
  assert.equal(f.rows().find((r) => r.id === CAFE.id).source, 'osm');
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/batch', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` }, body: JSON.stringify({ limit: 25 }) });
  const batch = (await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).prospects;
  assert.deepEqual(batch.map((p) => p.id), [opened.id, CAFE.id, old.id], 'a recent opening beats the menu-file prospect; an old one does not');
  assert.equal(batch[0].opened_on, opened.opened_on);
});

test('a new opening is looked up on the web once, then served from the database', async () => {
  const f = await setup();
  f.env.ANTHROPIC_API_KEY = 'test';
  let calls = 0; let sent = null;
  const fetchStub = async (url, init) => {
    calls++; sent = JSON.parse(init.body);
    return Response.json({ model: 'claude-haiku-5-5', usage: { input_tokens: 100, output_tokens: 20 }, content: [
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'Fresh Noodle Bar' } },
      { type: 'tool_use', id: 't1', name: 'record_output', input: { website: 'https://freshnoodle.example/', email: 'Hello@FreshNoodle.example', phone: '(415) 555-0100' } }] });
  };
  const ask = async (body) => handleProspectLookup(new Request('https://menu-made.com/api/system/prospects/lookup', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(f.good)}` }, body: JSON.stringify(body) }), f.env, { deps: { fetch: fetchStub } });
  const body = { id: 'sf/1234567-01-001', name: 'Fresh Noodle Bar', address: '500 Kearny St', opened_on: recent(10) };
  let out = await (await ask(body)).json();
  assert.deepEqual(out, { ok: true, website: 'https://freshnoodle.example/', email: 'hello@freshnoodle.example', phone: '(415) 555-0100' });
  assert.equal(sent.tools[0].type, 'web_search_20250305', 'web search is offered before the result is recorded');
  assert.equal(sent.tools[0].max_uses, 1, 'one web search per business (owner, Dec 14, 2026)');
  assert.equal(sent.tools.at(-1).name, 'record_output');
  out = await (await ask(body)).json();
  assert.equal(out.cached, true); assert.equal(calls, 1, 'no second web lookup');
  const row = f.rows()[0];
  assert.equal(row.source, 'sf_registry'); assert.ok(row.looked_up_at);
  // The finder's later post keeps what the lookup found.
  await f.post({ run_id: '2', prospects: [{ ...body, city: 'San Francisco', website: 'https://freshnoodle.example/', email: 'hello@freshnoodle.example', gaps: ['no_tap_to_call'], offer_code: 'WEBSITE_PACKAGE', score: 11 }] });
  assert.equal(f.rows()[0].looked_up_at, row.looked_up_at);
  assert.equal((await ask({ ...body, id: 'node/5' })).status, 400, 'only registry openings are looked up');
});

// Nov 16, 2026 (owner: "Emails are getting no response", then "Do all"): unsent iCloud drafts go back to the auto-sender.
test('release: unsent drafts go back to the auto-sender, never past two emails per business', async () => {
  const f = await setup();
  await f.post({ prospects: [CAFE, { ...CAFE, id: 'node/201', email: 'a@two.example' }, { ...CAFE, id: 'node/202', email: 'b@three.example' }, { ...CAFE, id: 'node/203', email: 'c@four.example' }] });
  const t = '2026-11-16T15:45:00.000Z';
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'DRAFTED', drafted_at = ? WHERE id = 'node/101'`).run(t);
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'SENT', sent_at = '2026-11-02T04:00:00Z', followup_drafted_at = ? WHERE id = 'node/201'`).run(t);
  // A holiday draft to someone already emailed once: its mark also set the follow-up mark at the same moment.
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'SENT', sent_at = '2026-11-02T04:00:00Z', holiday_drafted_at = ?, followup_drafted_at = ? WHERE id = 'node/202'`).run(t, t);
  // A holiday draft to a new business moved it to DRAFTED.
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'DRAFTED', holiday_drafted_at = ?, followup_drafted_at = ? WHERE id = 'node/203'`).run(t, t);
  const drafts = { ...f.good, aud: 'menu-made-prospect-drafts', job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master' };
  const req = new Request('https://menu-made.com/api/system/prospects/release', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(drafts)}` },
    body: JSON.stringify({ first: ['node/101'], followup: ['node/201'], holiday: ['node/202', 'node/203'] }) });
  assert.equal((await (await worker.fetch(req, f.env, { waitUntil() {} })).json()).changed, 4);
  const rows = Object.fromEntries(f.rows().map((r) => [r.id, r]));
  assert.equal(rows['node/101'].status, 'NEW'); assert.equal(rows['node/101'].drafted_at, null);
  assert.equal(rows['node/201'].status, 'SENT'); assert.equal(rows['node/201'].followup_drafted_at, null);
  assert.equal(rows['node/202'].status, 'SENT'); assert.equal(rows['node/202'].holiday_drafted_at, null); assert.equal(rows['node/202'].followup_drafted_at, null);
  assert.equal(rows['node/203'].status, 'NEW'); assert.equal(rows['node/203'].followup_drafted_at, null);
  const outsider = { ...drafts, job_workflow_ref: 'Someone/Else/.github/workflows/x.yml@refs/heads/main' };
  const bad = new Request('https://menu-made.com/api/system/prospects/release', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await f.sign(outsider)}` }, body: '{}' });
  assert.notEqual((await worker.fetch(bad, f.env, { waitUntil() {} })).status, 200);
});

test('prospect emails are short plain-text notes: one link, free first, a question, the opt-out and address', async () => {
  const { build, buildFollowup, buildFirstFollowup } = await import('../tools/prospects/email.mjs');
  const p = { name: 'Sample Cafe', website: 'https://samplecafe.example/', gaps_json: '["menu_pdf"]', offer_code: 'ONLINE_MENU_QR' };
  const all = [build(p, 'https://menu-made.com/api/menu-preview/abc'), build(p), build({ ...p, gaps_json: '["no_phone_layout"]', offer_code: 'WEBSITE_PACKAGE' }, 'https://menu-made.com/x', 'website'),
    buildFollowup({ ...p, url: 'https://menu-made.com/api/menu-preview/abc' }), buildFollowup({ ...p, demo_kind: 'website', url: 'https://menu-made.com/x' }), buildFirstFollowup(p, 'https://menu-made.com/api/menu-preview/abc'), buildFirstFollowup(p)];
  for (const e of all) {
    assert.equal(e.html, null, 'plain text only');
    assert.equal((e.text.match(/https?:\/\//g) || []).length, 1, `one link: ${e.subject}`);
    assert.match(e.text, /\?/, 'ends on a question or an easy reply');
    assert.match(e.text, /no thanks/); assert.match(e.text, /706 Kearny St/);
    assert.doesNotMatch(e.text, /\$144|restaurant|[Pp]ay |→/);
    assert.ok(e.text.split(/\s+/).length < 170, `short: ${e.subject}`);
  }
  assert.equal(all[0].subject, "Sample Cafe's menu on a phone");
  assert.equal(all[3].subject, "Following up: Sample Cafe's menu on a phone", 'the follow-up names the first email, with no fake "Re:" (Dec 2, 2026)');
  assert.match(all[0].text, /free/i);
  const holiday = build({ ...p, holiday_note: true }, 'https://menu-made.com/api/menu-preview/abc');
  assert.match(holiday.text, /P\.S\. .*Christmas.*Just reply\./); assert.equal((holiday.text.match(/https?:\/\//g) || []).length, 1);
});
