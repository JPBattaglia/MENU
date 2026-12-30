// Rep showcase (Nov 19, 2026): on a walk-in, a rep-mode preview shows every format on the spot, with no approval,
// and public previews get none of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupWaiverOn } from './src/checkout/quote.js';
import { createD1, createR2 } from './test-support/d1.mjs';
import { repUrl } from './src/marketing/rep-link.js';
const { default: worker } = await import('./src/worker.js');

const TOKEN = 'a'.repeat(36);
const PUBLIC = 'b'.repeat(36);
const menu = {
  sections: [
    { name: 'Dim sum', items: [{ name: 'Har gow', description: 'Shrimp dumplings, 4 pieces', price: '6.50' }, { name: 'Siu mai', description: 'Pork and shrimp', price: '6.00' }] },
    { name: 'Noodles', items: [{ name: 'Wonton noodle soup', description: 'House broth', price: '12.95' }, { name: 'Beef chow fun', description: '', price: '15.50' }] }
  ],
  notes: 'Cash and cards accepted.'
};

async function setup() {
  const env = { DB: createD1(), ASSETS: createR2(), PRODUCTION_RUNNER_SECRET: 'test-secret' };
  const now = new Date().toISOString();
  const ends = new Date(Date.now() + 72 * 3600e3).toISOString();
  for (const [token, campaign] of [[TOKEN, 'rep'], [PUBLIC, null]]) {
    env.DB.raw.prepare(`INSERT INTO menu_previews (token, request_id, email, business, campaign, status, created_at, expires_at) VALUES (?, 'r', 'owner@cafe.example', 'Golden Dragon', ?, 'READY', ?, ?)`).run(token, campaign, now, ends);
    await env.ASSETS.put(`menu-previews/${token}/data.json`, JSON.stringify({ business: 'Golden Dragon', menu, custom: {} }));
  }
  // get: the rep's own device (its cookie); asBusiness: the same address opened by anyone else.
  const Cookie = `mm_rep=${new URL(await repUrl(env)).searchParams.get('rep')}`;
  const get = (path) => worker.fetch(new Request(`https://menu-made.com${path}`, { headers: { Cookie } }), env, { waitUntil() {} });
  const asBusiness = (path) => worker.fetch(new Request(`https://menu-made.com${path}`), env, { waitUntil() {} });
  return { env, get, asBusiness };
}

test('a rep preview shows every format, watermarked and not printable, with no approval step', async () => {
  const { get } = await setup();
  let printPage0;
  const hub = await get(`/api/menu-preview/showcase/${TOKEN}/classic`);
  assert.equal(hub.status, 200);
  const hubHtml = await hub.text();
  for (const f of ['qr', 'tent', 'trifold', 'print', 'tv']) assert.ok(hubHtml.includes(`/showcase/${TOKEN}/classic/${f}`), `hub links ${f}`);
  assert.match(hubHtml, /Golden Dragon/);
  assert.doesNotMatch(hubHtml, /NOT%20LIVE/, 'the list of formats has no watermark; each format below keeps it');
  assert.match(hubHtml, /@media print/, 'and still can\'t be printed');
  assert.match(hubHtml, new RegExp(`<nav class="mm-show"[^>]*><a href="https://menu-made\\.com/api/menu-preview/view/${TOKEN}/classic">&larr; Generate menu</a>`), 'a way back to the Generate menu page');

  for (const f of ['qr', 'tent', 'trifold', 'print', 'tv']) {
    const res = await get(`/api/menu-preview/showcase/${TOKEN}/classic/${f}`);
    assert.equal(res.status, 200, f);
    const html = await res.text();
    assert.match(html, /NOT%20LIVE/, `${f} is watermarked`);
    assert.match(html, /@media print/, `${f} can't be printed`);
    assert.match(html, /All formats/, `${f} has a way back`);
  }
  const qr = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/qr`)).text();
  assert.match(qr, /<svg/);
  // Paper formats are drawn in a frame one sheet wide and scaled to the screen (owner, Dec 16, 2026: the print menu
  // "looks wide"): the sheet itself is the frame's document.
  const sheetOf = (page) => /<iframe [^>]*srcdoc="([^"]*)"/.exec(page)[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#039;', "'").replaceAll('&amp;', '&');
  const tentPage = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/tent`)).text();
  const tent = sheetOf(tentPage);
  assert.match(tent, /Scan for/);
  assert.equal(tent.split('<div class="face">').length, 3, 'the whole sheet: both faces');
  assert.doesNotMatch(tentPage + tent, /\.face:first-child\{display:none/, 'neither face is hidden');
  assert.match(tentPage, /class="mm-fold">Fold along the dashed line/);
  assert.match(tentPage, /var W=816,H=1056,T=true/, 'a letter sheet, shown turned on its side');
  assert.match(tentPage, /rotate\(90deg\)/);
  const trifoldPage = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/trifold`)).text();
  assert.match(trifoldPage, /var W=1056,H=1367,T=false/, 'the tri-fold is a letter sheet on its side');
  // A tri-fold that overflows in this design marks itself, and the page shows the note in its place.
  assert.match(sheetOf(trifoldPage), /setAttribute\("data-tri-fold", "over"\)/);
  assert.match(trifoldPage, /var N="This menu is too long for a tri-fold in this design\. [^"]*",gone=false;/);
  // The note is a card in the middle of the page in the design's own colors (Classic: cream paper, gold highlight).
  assert.match(trifoldPage, /n\.style\.cssText="background:#fbf6ec;color:#[0-9a-f]{6};border:2px solid #[0-9a-f]{6};font-family:[^;]*serif";/);
  assert.match(trifoldPage, /\.mm-over\{display:grid;place-items:center;min-height:calc\(100vh - 110px\)/);
  assert.match(printPage0 = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/print`)).text(), /var N="",gone=false;/, 'only the tri-fold has it');
  const printPage = await (await get(`/api/menu-preview/showcase/${TOKEN}/bistro/print`)).text();
  assert.match(printPage, /var W=816,H=1056,T=false/, 'the print menu is one letter page wide, whatever the screen');
  assert.match(printPage, /<iframe [^>]*sandbox="allow-scripts allow-same-origin" srcdoc=/);
  // The frame grows to the sheet's full height two ways (owner, Dec 16, 2026: page 2 was cut off on his tablet), and
  // is never locked against scrolling.
  assert.match(printPage, /addEventListener\("message",function\(e\)\{[^}]*if\(e\.data\.mmSheet\)tall\(e\.data\.mmSheet\);\}\)/, 'the sheet reports its height');
  assert.match(printPage, /f\.contentDocument/, 'and the page reads it too');
  assert.doesNotMatch(printPage, /scrolling="no"/);
  assert.doesNotMatch(sheetOf(printPage), /html\{overflow:hidden/);
  assert.doesNotMatch(printPage, /width:max-content/);
  const print = sheetOf(printPage);
  assert.match(print, /Har gow/);
  const tv = await (await get(`/api/menu-preview/showcase/${TOKEN}/modern/tv`)).text();
  assert.match(tv, /srcdoc=/);
  assert.match(tv, /Wonton noodle soup/);
  if (/Screen 2/.test(tv)) assert.match(tv, /setInterval\(function\(\)\{n=n%total\+1;[\s\S]*\},12000\)/, 'a long menu moves to the next screen by itself');
  else assert.doesNotMatch(tv, /setInterval/);
});

test('public previews, unknown designs and formats, and ended previews get no showcase', async () => {
  const { env, get } = await setup();
  assert.equal((await get(`/api/menu-preview/showcase/${PUBLIC}/classic`)).status, 410);
  assert.equal((await get(`/api/menu-preview/showcase/${PUBLIC}/classic/tent`)).status, 410);
  assert.equal((await get(`/api/menu-preview/showcase/${TOKEN}/nosuch/qr`)).status, 410);
  assert.equal((await get(`/api/menu-preview/showcase/${TOKEN}/classic/pdf`)).status, 410);
  env.DB.raw.prepare(`UPDATE menu_previews SET expires_at = ? WHERE token = ?`).run(new Date(Date.now() - 1000).toISOString(), TOKEN);
  assert.equal((await get(`/api/menu-preview/showcase/${TOKEN}/classic/qr`)).status, 410);
});

test('only a rep preview page has the All formats button', async () => {
  const { env, get } = await setup();
  const { storeMenuDesigns } = await import('./src/marketing/public-preview.js');
  for (const token of [TOKEN, PUBLIC]) await storeMenuDesigns(env, token, { business: 'Golden Dragon', menu, custom: {} });
  const rep = await (await get(`/api/menu-preview/view/${TOKEN}/trattoria`)).text();
  assert.ok(rep.includes(`href="/api/menu-preview/showcase/${TOKEN}/trattoria"`), 'rep preview links its showcase for the design on screen');
  const pub = await (await get(`/api/menu-preview/view/${PUBLIC}/trattoria`)).text();
  assert.ok(!pub.includes('mm-gen-all'), 'public preview has no showcase button');
});

function stubAi(t) {
  const asked = [];
  const emails = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url) === 'https://api.resend.com/emails') { emails.push(JSON.parse(init.body)); return Response.json({ id: `e${emails.length}` }); }
    if (String(url) === 'https://api.anthropic.com/v1/messages') {
      const prompt = JSON.parse(init.body).messages[0].content;
      const texts = JSON.parse(/\n(\[[\s\S]*\])\n/.exec(prompt)[1]);
      asked.push(texts);
      return Response.json({ model: 'test', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 },
        content: [{ type: 'tool_use', name: 'record_output', input: { translations: texts.map((x) => `ZH ${x}`) } }] });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
  t.after(() => { globalThis.fetch = real; });
  return { asked, emails };
}

test('Languages: a tap translates the menu once, then it is saved; English shows every language to pick', async (t) => {
  const { env, get } = await setup();
  env.ANTHROPIC_API_KEY = 'sk-test';
  const ai = stubAi(t);
  const english = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/lang`)).text();
  assert.match(english, /中文（繁體）/);
  assert.match(english, /Har gow/);
  assert.equal(ai.asked.length, 0, 'English costs nothing');
  const zh = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/lang?lang=zh-Hant`)).text();
  assert.match(zh, /ZH Har gow/);
  assert.match(zh, /ZH Dim sum/);
  assert.match(zh, /6\.50/, 'prices unchanged');
  assert.equal(ai.asked.length, 1);
  await get(`/api/menu-preview/showcase/${TOKEN}/classic/lang?lang=zh-Hant`);
  assert.equal(ai.asked.length, 1, 'a second tap is free');
});

test('buying: the list of formats ends with a phone checkout QR and a tablet checkout at the new prices; no free plan; the inbox is never prefilled', async (t) => {
  const { env, get } = await setup();
  env.OWNER_EMAIL = 'rep-inbox@menu-made.example';
  env.DB.raw.prepare(`UPDATE menu_previews SET email = ? WHERE token = ?`).run('rep-inbox@menu-made.example', TOKEN);
  const hub = await (await get(`/api/menu-preview/showcase/${TOKEN}/garden`)).text();
  assert.ok(hub.includes(`/api/menu-preview/choose/${TOKEN}/garden`), 'checkout keeps the design on screen');
  assert.match(hub, /Scan with your phone to sign up/);
  assert.match(hub, setupWaiverOn() ? /no setup fee, just from \$19\.99\/mo with MΞNU Plus/ : /\$149 setup, then from \$19\.99\/mo with MΞNU Plus/);
  assert.match(hub, /Pro &amp; Max/, 'the tri-fold is marked Pro');
  // Owner, Dec 16, 2026: Pro and Max are not the same; the plans sit side by side and Max shows what it adds.
  assert.match(hub, /<section class="plan"><h3>MΞNU Pro<\/h3><p class="cost"><b>\$39\/mo<\/b>[^<]*<\/p><p class="adds">Everything in Plus, and:<\/p><ul><li>Your whole website, hosted on your own domain<\/li><li>Change your menu once and your website changes too<\/li><li>Building the website: \$299 once, or included yearly<\/li><li>Tri-fold to-go menu<\/li><\/ul>/);
  assert.match(hub, /<section class="plan max"><span class="tag">We do the work<\/span><h3>MΞNU Max<\/h3><p class="cost"><b>\$79\/mo<\/b> no setup fee<\/p><p class="adds">Everything in Pro, and:<\/p><ul><li>We make your menu and website changes, within 1 business day<\/li>[\s\S]*Replies to your Google reviews[\s\S]*Accessibility checks of your website/);
  assert.match(hub, setupWaiverOn() ? /<b>\$19\.99\/mo<\/b> no setup fee/ : /<b>\$19\.99\/mo<\/b> \+ \$149 setup/);
  assert.match(hub, /\.plan\.max\{background:linear-gradient\(180deg,#0a7b85,#086871\);color:#fff;border:1px solid cyan/, 'the Max card in the site\'s own card colors');
  assert.ok(!/Start free|name="email"/.test(hub), 'no free plan');
  assert.ok(!hub.includes('rep-inbox@'), 'your inbox is not shown as their email');
  const handoff = await (await get(`/api/menu-preview/handoff/${TOKEN}`)).json();
  assert.equal(handoff.email, '', 'checkout does not prefill your inbox');
  const free = await worker.fetch(new Request(`https://menu-made.com/api/menu-preview/free/${TOKEN}`, { method: 'POST' }), env, { waitUntil() {} });
  assert.equal(free.status, 410, 'the free plan is off');
});

// Owner, Dec 16, 2026: "in the event that a menu is too large to fit onto a trifold then it needs to be omitted".
test('a menu too long for a tri-fold has none: no card, a line saying why, and the print menu still has every page', async () => {
  const { env, get } = await setup();
  const long = { sections: Array.from({ length: 14 }, (_, s) => ({ name: `Section ${s + 1}`, items: Array.from({ length: 16 }, (_, i) => ({ name: `Dish ${s + 1}-${i + 1} with a longer name`, description: 'A full description of the dish with its main ingredients and how it is cooked', price: `${10 + i}.50` })) })), notes: '' };
  await env.ASSETS.put(`menu-previews/${TOKEN}/data.json`, JSON.stringify({ business: 'Golden Dragon', menu: long, custom: {} }));
  const hub = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic`)).text();
  assert.ok(!hub.includes(`/showcase/${TOKEN}/classic/trifold`), 'no tri-fold card');
  assert.match(hub, /<p class="none">The length of this menu does not fit into a tri-fold menu\.<\/p>/);
  for (const f of ['qr', 'tent', 'print', 'tv', 'lang']) assert.ok(hub.includes(`/showcase/${TOKEN}/classic/${f}`), `${f} is still offered`);
  const trifold = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/trifold`)).text();
  assert.match(trifold, /The length of this menu does not fit into a tri-fold menu\./);
  assert.doesNotMatch(trifold, /<iframe/);
  const print = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/print`)).text();
  assert.match(print, /<iframe /, 'the print menu is drawn');
  assert.match(print, /Dish 14-16 with a longer name/, 'with the last dish of the last section');
  // A menu the planner fits only small or with the flap keeps its card: it fits most designs ("It fits in most of
  // the other templates"), and the tri-fold page itself drops the sheet in a design where it overflows.
  const middle = { sections: Array.from({ length: 11 }, (_, s) => ({ name: `Section ${s + 1}`, items: Array.from({ length: 6 }, (_, i) => ({ name: `Dish ${s + 1}-${i + 1}`, description: 'Tomato, mozzarella, basil, olive oil', price: `${10 + i}` })) })), notes: '' };
  await env.ASSETS.put(`menu-previews/${TOKEN}/data.json`, JSON.stringify({ business: 'Golden Dragon', menu: middle, custom: {} }));
  const mid = await (await get(`/api/menu-preview/showcase/${TOKEN}/classic`)).text();
  assert.ok(mid.includes(`/showcase/${TOKEN}/classic/trifold`), 'the in-between menu keeps its tri-fold card');
  assert.match(await (await get(`/api/menu-preview/showcase/${TOKEN}/classic/trifold`)).text(), /<iframe /);
  // The short menu keeps its tri-fold.
  const short = await setup();
  assert.ok((await (await short.get(`/api/menu-preview/showcase/${TOKEN}/classic`)).text()).includes(`/showcase/${TOKEN}/classic/trifold`));
});

test('the business opening the same preview link gets the preview and Customize, never the rep pages (owner, Dec 28, 2026)', async () => {
  const { get, asBusiness } = await setup();
  const view = `/api/menu-preview/view/${TOKEN}/classic`;
  const mine = await (await get(view)).text(), theirs = await (await asBusiness(view)).text();
  assert.match(mine, /All formats/);
  assert.doesNotMatch(theirs, /All formats|\/showcase\//);
  assert.match(theirs, /Customize/);
  for (const f of ['', '/qr', '/lang?lang=es']) {
    const res = await asBusiness(`/api/menu-preview/showcase/${TOKEN}/classic${f}`);
    assert.equal(res.status, 303); assert.equal(res.headers.get('Location'), view);
  }
});
