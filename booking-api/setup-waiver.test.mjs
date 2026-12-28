import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { setupWaiverOn } from './src/checkout/quote.js';
import { noSetupWords, withNoSetupWords } from './src/store-app/no-setup-words.js';
const hybrid = await import('./src/store-app/hybrid.js');

// No setup fee on any MΞNU plan (owner, Dec 28, 2026); it used to end with the holidays.
test('no setup fee on any plan, on any date', () => {
  for (const at of ['2026-12-31T23:59:00-08:00', '2027-01-01T00:00:00-08:00', '2028-06-01T00:00:00Z']) assert.equal(setupWaiverOn(Date.parse(at)), true, at);
});

test('the app is sent the permanent wording, before and after New Year', async () => {
  const offers = [{ code: 'ONLINE_MENU_QR', name: 'Online Menu + QR', kind: 'ONE_TIME', on_sale: true, price_cents: 14900 }, { code: 'HOLIDAY_MENU', name: 'Holiday Menu', kind: 'ONE_TIME', on_sale: true, price_cents: 5900 }];
  for (const at of ['2026-12-28T18:00:00Z', '2027-01-01T09:00:00Z', '2027-03-02T18:00:00Z']) {
    const content = noSetupWords(hybrid.menumadeContent({ ok: true, offers }, { now: Date.parse(at) }));
    assert.equal(content.services.find((s) => s.name === 'Online Menu + QR').price, 'From $19.99/mo, no setup fee', at);
    assert.match(content.generators[0].buttons[2].text, /MΞNU Plus from \$19\.99\/mo, with no setup fee, for your menu online/, at);
    assert.equal(content.plans_note, 'No setup fee on any plan. Holiday menus are free with any plan.', at);
    assert.doesNotMatch(JSON.stringify(content), /\$149|setup[^"]*Dec 31|normally/, at);
    assert.doesNotMatch(JSON.stringify(content), /tri-fold (?!to-go menu)/i, at);
  }
  const sent = await withNoSetupWords(Response.json({ ok: true, a: ['x, no setup through Dec 31'] }, { headers: { 'Cache-Control': 'public, max-age=60' } }));
  assert.equal(sent.headers.get('cache-control'), 'public, max-age=60'); assert.deepEqual(await sent.json(), { ok: true, a: ['x, no setup fee'] });
  const empty = new Response(null, { status: 204 });
  assert.equal(await withNoSetupWords(empty), empty, 'anything else is passed through');
});

test('no page quotes a menu setup price', () => {
  const root = new URL('../', import.meta.url);
  for (const f of readdirSync(root).filter((n) => n.endsWith('.html'))) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /data-price-for="ONLINE_MENU_QR"|\$149 setup|data-setup-w/, f);
});
