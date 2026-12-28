// Free Website Package preview (owner, Nov 5, 2026): a business sees its own site before paying, and prospect emails
// carry one. Run: node --no-warnings --test booking-api/website-preview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createD1, createR2 } from './test-support/d1.mjs';

const { default: worker } = await import('./src/worker.js');
const { offeringsFromMenu, prefillFromPreview, runWebsitePreviewReminders, PER_NETWORK_DAY, handleWebsitePreviewCreate } = await import('./src/marketing/website-preview.js');

const MENU = { sections: [{ name: 'Pizza', items: [{ name: 'Margherita', description: 'Mozzarella and basil', price: '$15' }, { name: 'Marinara', description: '', price: '$12' }] }], notes: '', unreadable: '' };
const COPY = { tagline: 'Pizza with mozzarella and basil', intro: 'Sample Pizza serves Margherita and Marinara pizza. Call ahead or stop by.', about: ['Sample Pizza makes Margherita pizza with mozzarella and basil, and a simple Marinara, for guests who stop by or call ahead.'], meta_description: 'Sample Pizza: Margherita and Marinara pizza, hours, address and phone number.', meta_about: 'About Sample Pizza and the pizza we make every day.' };
const PAGE_FACTS = { about: 'Family pizzeria serving Margherita and Marinara.', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: 'Mon-Sun: 11am-9pm', offerings: '# Pizza\nMargherita | Mozzarella and basil | $15' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';

function setup() {
  const env = { DB: createD1(), ASSETS: createR2(), ANTHROPIC_API_KEY: 'sk-ant-test', RESEND_API_KEY: 're_test' };
  const call = (path, init = {}) => worker.fetch(new Request(`https://menu-made.com${path}`, init), env, { waitUntil() {} });
  const create = (body) => call('/api/website-preview/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const get = (path, agent = PHONE) => call(path, { headers: { 'User-Agent': agent } });
  const upload = async ({ email = 'owner@pizza.example', ip = 'net-1' } = {}) => {
    const id = crypto.randomUUID();
    const storageKey = `private/inquiries/${id}/abc`;
    await env.ASSETS.put(storageKey, new Uint8Array([37, 80, 68, 70]));
    env.DB.raw.prepare(`INSERT INTO mm_booking_requests (id, payload, ip_hash, created_at) VALUES (?, ?, ?, ?)`).run(id,
      JSON.stringify({ type: 'inquiry', purpose: 'checkout', email, name: 'Pizza', document: { storageKey, contentType: 'application/pdf', name: 'menu.pdf', size: 4 } }), ip, Math.floor(Date.now() / 1000));
    return id;
  };
  return { env, call, create, get, upload };
}

// Claude: the menu read (record_menu), the copy and the page facts (generate's tool), by what each request asks for.
function stubApis(t, { siteStatus = 200, menu = MENU, site = '<html><body><h1>Sample Pizza</h1><p>Family pizzeria serving Margherita and Marinara. Call (415) 555-0100. 1 Main St, San Francisco. Open Mon-Sun 11am-9pm.</p></body></html>', pageFacts = PAGE_FACTS } = {}) {
  const calls = { menu: 0, copy: 0, facts: 0, email: 0, site: 0 };
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input?.url || input);
    if (url === 'https://api.anthropic.com/v1/messages') {
      const body = JSON.parse(init.body);
      const tool = body.tools?.[0]?.name;
      if (tool === 'record_menu') { calls.menu++; return Response.json({ model: 'claude-test', content: [{ type: 'tool_use', name: 'record_menu', input: menu }], usage: { input_tokens: 1, output_tokens: 1 } }); }
      const facts = JSON.stringify(body.tools[0].input_schema).includes('phone number exactly');
      if (facts) calls.facts++; else calls.copy++;
      return Response.json({ model: 'claude-test', content: [{ type: 'tool_use', name: tool, input: facts ? pageFacts : COPY }], usage: { input_tokens: 1, output_tokens: 1 } });
    }
    if (url === 'https://api.resend.com/emails') { calls.email++; return Response.json({ id: 'em_1' }); }
    if (url.startsWith('https://pizza.example')) { calls.site++; return new Response(siteStatus === 200 ? site : '', { status: siteStatus, headers: { 'Content-Type': 'text/html' } }); }
    throw new Error(`unexpected fetch ${url}`);
  };
  t.after(() => { globalThis.fetch = original; });
  return calls;
}

test('the menu becomes the builder\'s offerings text', () => {
  assert.equal(offeringsFromMenu(MENU), '# Pizza\nMargherita | Mozzarella and basil | $15\nMarinara | $12');
});

test('an upload becomes a watermarked, unindexed website preview with its own pages, emailed, and checkout can pick it up', async (t) => {
  const f = setup();
  const calls = stubApis(t);
  const res = await f.create({ request_id: await f.upload(), email: 'Owner@Pizza.example', business: 'Sample Pizza', phone: '(415) 555-0100', hours: 'Mon-Sun: 11am-9pm' });
  const out = await res.json();
  assert.equal(res.status, 200, JSON.stringify(out));
  // The site generator: the link opens design 1; Generate site walks the nine designs; Choose this site goes to checkout.
  assert.match(out.url, /^https:\/\/menu-made\.com\/api\/website-preview\/view\/[a-f0-9]{36}\/d\/bistro\/index\.html$/);
  const first = await (await f.get(new URL(out.url).pathname)).text();
  for (const words of ['Design 1 of 12: Bistro', 'Sample Pizza', 'href="menu.html"', 'PREVIEW%20%C2%B7%20NOT%20LIVE', '@media print', 'noindex', `d/studio/index.html">Generate site`, `service=sitefiles&amp;wpreview=${out.token}&amp;design=bistro`, 'Choose this site: $299']) assert.ok(first.includes(words), words);
  assert.doesNotMatch(first, /href="styles\.css"/, 'styles are inside the page');
  assert.doesNotMatch(first, /id="menu"/, 'the menu is not on the home page (owner, Nov 6)');
  const designMenu = await (await f.get(`/api/website-preview/view/${out.token}/d/trattoria/menu.html`)).text();
  assert.match(designMenu, /Margherita/); assert.match(designMenu, /Choose this site/);
  const last = await (await f.get(`/api/website-preview/view/${out.token}/d/neon/index.html`)).text();
  assert.ok(last.includes('Design 12 of 12: Neon') && last.includes('d/bistro/index.html">Generate site'), 'the last design wraps to the first');
  assert.equal((await f.get(`/api/website-preview/view/${out.token}/d/nope/index.html`)).status, 410);
  const home = await f.get(new URL(out.url).pathname.replace('d/bistro/index.html', 'index.html'));
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const html = await home.text();
  for (const words of ['Sample Pizza', 'PREVIEW%20%C2%B7%20NOT%20LIVE', '@media print', 'See it in 12 designs', '$299', 'href="menu.html"', 'tel:']) assert.ok(html.includes(words), words);
  const menu = await (await f.get(new URL(out.url).pathname.replace('d/bistro/index.html', 'menu.html'))).text();
  assert.match(menu, /Margherita/); assert.match(menu, /\$15/);
  assert.equal((await f.get(new URL(out.url).pathname.replace('d/bistro/index.html', 'secret.txt'))).status, 404, 'only page files are served');
  assert.equal(calls.menu, 1); assert.equal(calls.copy, 1); assert.equal(calls.email, 1);
  const handoff = await (await f.get(`/api/website-preview/handoff/${out.token}`)).json();
  assert.deepEqual(handoff, { ok: true, business: 'Sample Pizza', email: 'owner@pizza.example', extra_pages: 0, extra_page_cents: 5000 });
  const prefill = await prefillFromPreview(f.env, 'owner@pizza.example');
  assert.equal(prefill.phone, '(415) 555-0100'); assert.match(prefill.offerings, /Margherita/);
});

// Real image bytes for uploads: PNG, JPEG and a fake "image" that is really text.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);

test('Make it yours: a logo, photos and a brand color rebuild all nine designs, and bad files are refused', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza', phone: '(415) 555-0100' })).json();
  const first = await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text();
  for (const words of ['>Customize</button>', 'Customize your site', 'Updating all 12 designs', 'class="mm-spin"', `action="/api/website-preview/customize/${out.token}"`, 'name="photos"', 'name="logo"', 'type="color"', 'Update all 12 designs']) assert.ok(first.includes(words), words);
  const post = (form) => f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: form });
  const form = new FormData();
  form.set('design', 'bistro');
  form.set('logo', new File([PNG], 'logo.png', { type: 'image/png' }));
  form.append('photos', new File([JPG], 'a.jpg', { type: 'image/jpeg' }));
  form.append('photos', new File([PNG], 'b.png', { type: 'image/png' }));
  form.set('brand', '#B22222'); form.set('use_brand', '1');
  form.set('logo_info', 't=1;l=0.020;c=0.60;b=0'); form.set('logo_bg', 'auto');
  const res = await post(form);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('Location'), `https://menu-made.com/api/website-preview/view/${out.token}/d/bistro/index.html`);
  for (const key of ['trattoria', 'bistro', 'night', 'farmhouse', 'fine', 'fresh', 'pop', 'coastal', 'taproom', 'studio', 'lounge', 'neon']) {
    const html = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/index.html`)).text();
    assert.ok(html.includes('img/logo.png'), `${key}: logo`);
    assert.ok(html.includes('Using your logo, 2 photos, your color'), `${key}: panel shows what is in use`);
  }
  const all = (await Promise.all(['index', 'menu', 'about', 'contact'].map(async (p) => (await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/${p}.html`)).text()))).join('');
  assert.ok(all.includes('img/photo-1.jpg'), 'photos appear in the design');
  assert.ok(all.toLowerCase().includes('#b22222'), 'the brand color is used');
  // The logo is a paid item (owner, Dec 8, 2026): the preview never serves the clean file. With no browser to stamp it,
  // a placeholder; with one, a small PNG marked PREVIEW, drawn once and kept.
  const img = await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/img/logo.png`);
  assert.equal(img.status, 200); assert.equal(img.headers.get('Content-Type'), 'image/svg+xml');
  assert.match(await img.text(), /Your logo/, 'a placeholder, not their logo');
  const STAMPED = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(200).fill(7)]);
  let drawn = 0, sent = '';
  f.env.BROWSER = { quickAction: async (kind, opts) => { drawn++; sent = opts.html; assert.equal(kind, 'screenshot'); return new Response(STAMPED); } };
  const marked = await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/img/logo.png`);
  assert.equal(marked.headers.get('Content-Type'), 'image/png');
  assert.deepEqual(new Uint8Array(await marked.arrayBuffer()), STAMPED, 'the stamped copy, not the upload');
  assert.match(sent, />PREVIEW</, 'stamped PREVIEW'); assert.match(sent, /max-width:260px/, 'drawn small');
  await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/img/logo.png`);
  assert.equal(drawn, 1, 'drawn once per logo');
  delete f.env.BROWSER;
  assert.equal((await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/img/data.json`)).status, 404, 'only the images are served');
  const data = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(data.site.photos.length, 2); assert.equal(data.site.brand, '#b22222'); assert.equal(data.customized, 1);
  assert.deepEqual(data.site.logo.info, { t: 1, l: 0.02, c: 0.6, b: 0 }, 'the browser measurement is kept');
  assert.equal(data.site.logo_bg, 'auto');
  assert.ok(first.includes('name="logo_bg"') && first.includes('name="logo_info"'), 'Logo background and measurement fields');
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/night/index.html`)).text(), /<img class="logo logo-badge"/, 'a dark logo on Night Market gets a badge');
  const dark = new FormData(); dark.set('design', 'bistro'); dark.set('logo_bg', 'dark');
  assert.equal((await post(dark)).status, 303);
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text(), /<img class="logo logo-badge" style="--plate:#/, 'the chosen Dark badge');
  assert.ok(first.includes('name="hide_name"') && first.includes('<summary>Logo and name</summary>') && first.includes('name="mm-own-g"'), 'Hide the name box; one group open at a time');
  assert.equal(JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text()).site.hide_name, undefined, 'a form without the box leaves it alone');
  const hide = new FormData(); hide.set('design', 'bistro'); hide.append('hide_name', '0'); hide.append('hide_name', '1');
  assert.equal((await post(hide)).status, 303);
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text(), /<span class="vh">Sample Pizza<\/span><\/a>/, 'name hidden in the header');
  const show = new FormData(); show.set('design', 'bistro'); show.append('hide_name', '0');
  assert.equal((await post(show)).status, 303);
  assert.equal(JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text()).site.hide_name, false, 'unticked shows it again');
  // Only a new color: the photos and logo stay; unticking the color goes back to each design's own.
  const colorOnly = new FormData(); colorOnly.set('design', 'night'); colorOnly.set('brand', '#000000');
  assert.equal((await post(colorOnly)).status, 303);
  const after = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(after.site.brand, ''); assert.equal(after.site.photos.length, 2); assert.ok(after.site.logo);
  // Not an image, or too many photos: refused, nothing changes.
  const bad = new FormData(); bad.set('logo', new File([new TextEncoder().encode('<svg onload=alert(1)>')], 'x.png', { type: 'image/png' }));
  assert.equal((await post(bad)).status, 400);
  const many = new FormData(); for (let i = 0; i < 7; i++) many.append('photos', new File([PNG], `${i}.png`, { type: 'image/png' }));
  assert.equal((await post(many)).status, 400);
  assert.equal(JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text()).customized, 5, 'color-only, Logo background and name updates counted; refused ones not');
  // An ended preview can't be changed.
  f.env.DB.raw.prepare(`UPDATE website_previews SET expires_at = '2000-01-01T00:00:00.000Z'`).run();
  assert.equal((await post(form)).status, 410);
  assert.equal((await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/img/logo.png`)).status, 404);
});

test('Change photo: a photo picked for a spot shows there in every design, the old one swaps places; never in the bought site (owner, Dec 5, 2026)', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza', phone: '(415) 555-0100' })).json();
  const form = new FormData(); form.set('design', 'bistro');
  for (const n of ['a', 'b', 'c', 'd', 'e']) form.append('photos', new File([JPG], `${n}.jpg`, { type: 'image/jpeg' }));
  assert.equal((await f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: form })).status, 303);
  const page = async (key, p) => (await f.get(`/api/website-preview/view/${out.token}/d/${key}/${p}.html`)).text();
  const spotSrc = (html, spot) => (new RegExp(`data-spot="${spot}" src="([^"]+)"`).exec(html) || [])[1] || '';
  const home = await page('trattoria', 'index');
  assert.ok(home.includes('id="mm-pick"') && home.includes('Change photo'), 'the picker is on the preview');
  const pickerScript = [...home.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((js) => js.includes('var D ='));
  assert.doesNotThrow(() => new Function(pickerScript), 'the picker script is valid JavaScript (a dropped escape once broke it)');
  assert.equal(spotSrc(home, 'home'), 'img/photo-1.jpg', 'upload order by default');
  assert.equal(spotSrc(await page('trattoria', 'about'), 'about'), 'img/photo-4.jpg');
  const pick = (body) => f.call(`/api/website-preview/photo/${out.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ design: 'trattoria', ...body }) });
  assert.equal((await (await pick({ spot: 'home', photo: 'img/photo-4.jpg' })).json()).ok, true);
  for (const key of ['trattoria', 'bistro', 'night', 'farmhouse', 'fine', 'fresh', 'pop', 'coastal', 'taproom', 'studio', 'lounge', 'neon']) {
    assert.equal(spotSrc(await page(key, 'index'), 'home'), 'img/photo-4.jpg', `${key}: the picked photo is at the top of Home`);
    assert.equal(spotSrc(await page(key, 'about'), 'about'), 'img/photo-1.jpg', `${key}: the photo it replaced moved to where it was`);
  }
  assert.equal((await (await pick({ spot: 'contact', photo: 'none' })).json()).ok, true);
  const contact = await page('bistro', 'contact');
  assert.equal(spotSrc(contact, 'contact'), '', 'No photo on Contact');
  assert.ok(!contact.includes('class="pb-img"'), 'no band photo');
  assert.equal((await pick({ spot: 'home', photo: 'none' })).status, 400, 'the top of Home always has a photo');
  assert.equal((await pick({ spot: 'home', photo: 'https://evil.example/x.jpg' })).status, 400, 'only their own photos');
  assert.equal((await pick({ spot: 'footer', photo: 'img/photo-2.jpg' })).status, 400);
  // Remove and upload from the picker (owner, Dec 5, 2026).
  assert.equal((await pick({ action: 'remove', photo: 'img/photo-1.jpg' })).status, 200);
  const afterRemove = await page('trattoria', 'index');
  assert.ok(!afterRemove.includes('src="img/photo-1.jpg"'), 'the removed photo is in no design');
  assert.equal((await pick({ action: 'remove', photo: 'img/nope.jpg' })).status, 400);
  const up = new FormData(); up.set('design', 'trattoria'); up.append('photos', new File([JPG], 'new.jpg', { type: 'image/jpeg' }));
  const upRes = await f.call(`/api/website-preview/photo/${out.token}`, { method: 'POST', headers: { Accept: 'application/json' }, body: up });
  assert.equal((await upRes.json()).ok, true);
  const listed = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text()).site.photos.map((p) => p.path);
  assert.equal(listed.length, 5, 'four left after the removal, plus the new one');
  assert.ok(!listed.includes('img/photo-1.jpg') || listed[0] === 'img/photo-1.jpg', 'the freed name is reused for the new photo, first');
  // The bought site is built from the same data, with the choices and without the picker or the spot marks.
  const data = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  const { buildDesignSite } = await import('./src/producers/website/templates/index.js');
  const files = buildDesignSite(data.site, data.copy, 'trattoria');
  const all = Object.values(files).join('');
  assert.ok(!all.includes('data-spot') && !all.includes('mm-pick') && !all.includes('Change photo'), 'nothing of the picker in the bought site');
  assert.ok(/<img[^>]*src="img\/photo-4\.jpg"/.test(files['index.html']), 'the choice carries into the bought site');
});

test('Customize details: motto, About, contact details, social and order links go into every design; bad links are refused', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza', phone: '(415) 555-0100' })).json();
  const first = await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text();
  for (const name of ['motto', 'about', 'phone', 'email', 'address', 'hours', 'instagram', 'facebook', 'tiktok', 'yelp', 'order_url', 'order_label']) assert.match(first, new RegExp(`name="${name}"`), name);
  assert.match(first, /name="phone" value="\(415\) 555-0100"/, 'fields start with what we have');
  const post = (form) => f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: form });
  const form = new FormData();
  form.set('design', 'fresh');
  form.set('motto', 'Wood-fired since 1998');
  form.set('about', 'Family-run on Columbus Ave.\n\nDough rests 48 hours.');
  form.set('phone', '(415) 555-0199'); form.set('email', 'Hello@SamplePizza.example'); form.set('address', '1 Grant Ave, San Francisco, CA'); form.set('hours', 'Mon-Sun: 11am-10pm');
  form.set('instagram', '@samplepizza'); form.set('facebook', 'facebook.com/samplepizza'); form.set('tiktok', ''); form.set('yelp', 'https://www.yelp.com/biz/sample-pizza');
  form.set('order_url', 'https://order.toasttab.com/online/sample-pizza'); form.set('order_label', 'Order online');
  assert.equal((await post(form)).status, 303);
  const data = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(data.site.instagram, 'https://www.instagram.com/samplepizza');
  assert.equal(data.site.facebook, 'https://facebook.com/samplepizza');
  assert.equal(data.site.email, 'hello@samplepizza.example');
  for (const key of ['trattoria', 'bistro', 'night', 'farmhouse', 'fine', 'fresh', 'pop', 'coastal', 'taproom', 'studio', 'lounge', 'neon']) {
    const pages = (await Promise.all(['index', 'about', 'contact'].map(async (p) => (await f.get(`/api/website-preview/view/${out.token}/d/${key}/${p}.html`)).text()))).join('');
    for (const words of ['Wood-fired since 1998', 'Dough rests 48 hours.', 'tel:4155550199', '1 Grant Ave', 'mailto:hello@samplepizza.example', 'https://www.instagram.com/samplepizza', 'https://www.yelp.com/biz/sample-pizza', 'href="https://order.toasttab.com/online/sample-pizza"', 'class="foot-social"']) assert.ok(pages.includes(words), `${key}: ${words}`);
    assert.ok(!pages.includes('tiktok.com'), `${key}: an empty link is left out`);
  }
  // Booking label; then bad input is refused and nothing changes.
  const book = new FormData(); book.set('design', 'fine'); book.set('order_url', 'opentable.com/r/sample'); book.set('order_label', 'Book a table');
  assert.equal((await post(book)).status, 303);
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text(), />Book a table</);
  for (const [field, value] of [['instagram', 'https://evil.example/x'], ['facebook', 'javascript:alert(1)'], ['order_url', 'not a link at all'], ['email', 'nope']]) {
    const bad = new FormData(); bad.set(field, value);
    assert.equal((await post(bad)).status, 400, `${field}: ${value}`);
  }
  const after = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(after.site.instagram, 'https://www.instagram.com/samplepizza'); assert.equal(after.site.email, 'hello@samplepizza.example');
});

test('a current website adds its about text, phone and address; the public limits hold', async (t) => {
  const f = setup();
  const calls = stubApis(t);
  const out = await (await f.create({ request_id: await f.upload({ email: 'a@pizza.example' }), email: 'a@pizza.example', business: 'Sample Pizza', website: 'pizza.example' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(calls.site, 2, 'read once for its facts, once for its logo, photos and links'); assert.equal(calls.facts, 1);
  const contact = await (await f.get(`/api/website-preview/view/${out.token}/contact.html`)).text();
  assert.match(contact, /1 Main St, San Francisco/);
  // Same email again: the same preview back, no new build.
  const again = await (await f.create({ request_id: await f.upload({ email: 'a@pizza.example' }), email: 'a@pizza.example', business: 'Sample Pizza' })).json();
  assert.equal(again.reused, true);
  for (let i = 1; i < PER_NETWORK_DAY; i++) await f.create({ request_id: await f.upload({ email: `n${i}@pizza.example` }), email: `n${i}@pizza.example`, business: 'X' });
  const blocked = await f.create({ request_id: await f.upload({ email: 'z@pizza.example' }), email: 'z@pizza.example', business: 'Y' });
  assert.equal(blocked.status, 429);
});

test('ended and unknown previews show a plain ended page', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload({ email: 'b@pizza.example' }), email: 'b@pizza.example', business: 'Sample Pizza' })).json();
  f.env.DB.raw.prepare(`UPDATE website_previews SET expires_at = '2000-01-01T00:00:00.000Z'`).run();
  const ended = await f.get(new URL(out.url).pathname);
  assert.equal(ended.status, 410);
  assert.equal((await f.get(`/api/website-preview/view/${'a'.repeat(36)}/index.html`)).status, 410);
});

test('clicking through every page of all nine designs counts nine opens; there is no open limit', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload({ email: 'c@pizza.example' }), email: 'c@pizza.example', business: 'Sample Pizza' })).json();
  const { DESIGN_KEYS } = await import('./src/producers/website/templates/designs.js');
  for (const key of DESIGN_KEYS) for (const page of ['index', 'menu', 'about', 'contact']) {
    const res = await f.get(`/api/website-preview/view/${out.token}/d/${key}/${page}.html`);
    assert.ok([200, 404, 410].includes(res.status));
    assert.notEqual(res.status, 410, `${key}/${page} must not end the preview`);
  }
  const opens = () => f.env.DB.raw.prepare(`SELECT open_count AS n FROM website_previews WHERE token = ?`).get(out.token).n;
  assert.equal(opens(), DESIGN_KEYS.length);
  f.env.DB.raw.prepare(`UPDATE website_previews SET open_count = 5000`).run();
  assert.equal((await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).status, 200, 'no open limit (owner, Nov 7, 2026): only the end date');
});

async function prospectSetup(rows) {
  const f = setup();
  const b64u = (v) => Buffer.from(v).toString('base64url');
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const kid = `kid-site-${crypto.randomUUID()}`;
  f.env.RENDER_OIDC_FETCH = async () => Response.json({ keys: [{ ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'RS256', use: 'sig' }] });
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://token.actions.githubusercontent.com', aud: 'menu-made-prospect-drafts', exp: now + 300, nbf: now - 5, repository: 'JPBattaglia/MENU', ref: 'refs/heads/master',
    job_workflow_ref: 'JPBattaglia/MENU/.github/workflows/prospect-drafts.yml@refs/heads/master', event_name: 'workflow_dispatch' };
  const h = b64u(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })); const b = b64u(JSON.stringify(claims));
  const jwt = `${h}.${b}.${b64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${h}.${b}`))))}`;
  f.post = (path, body) => f.call(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` }, body: JSON.stringify(body) });
  const t = new Date().toISOString();
  for (const r of rows) f.env.DB.raw.prepare(`INSERT INTO prospects (id, name, city, address, phone, website, cuisine, status, gaps_json, offer_code, email, found_at, checked_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, ?, ?)`)
    .run(r.id, r.name, r.city || null, r.address || null, r.phone || null, r.website || null, r.cuisine || null, r.gaps, r.offer, r.email, t, t, t);
  return f;
}

test('prospects: a bad-on-phone site is rebuilt from its own page; a no-website business from its listing; follow-ups know it is a website', async (t) => {
  const f = await prospectSetup([
    { id: 'node/10', name: 'Sample Pizza', website: 'https://pizza.example', gaps: '["no_phone_layout"]', offer: 'CONVERSION_FIX', email: 'hi@pizza.example' },
    { id: 'node/11', name: 'Corner Deli', city: 'Oakland', address: '9 Elm St, Oakland', phone: '510-555-0101', cuisine: 'sandwich', gaps: '["no_website"]', offer: 'WEBSITE_PACKAGE', email: 'hi@deli.example' },
    { id: 'node/12', name: 'Ghost Cafe', gaps: '["no_website"]', offer: 'WEBSITE_PACKAGE', email: 'hi@ghost.example' }
  ]);
  const calls = stubApis(t);
  const rebuilt = await (await f.post('/api/system/prospects/site-demo', { id: 'node/10' })).json();
  assert.equal(rebuilt.ok, true, JSON.stringify(rebuilt)); assert.equal(rebuilt.from, 'their website');
  assert.equal(calls.site, 2, 'its page read for facts, and for its logo and photos');
  const html = await (await f.get(new URL(rebuilt.url).pathname)).text();
  assert.match(html, /A private preview made for you by Menu-made/);
  const listing = await (await f.post('/api/system/prospects/site-demo', { id: 'node/11' })).json();
  assert.equal(listing.ok, true, JSON.stringify(listing)); assert.equal(listing.from, 'their listing');
  const pages = f.env.DB.raw.prepare(`SELECT page_count FROM website_previews WHERE prospect_id = 'node/11'`).get().page_count;
  assert.equal(pages, 3, 'no menu: home, about, contact');
  const empty = await (await f.post('/api/system/prospects/site-demo', { id: 'node/12' })).json();
  assert.equal(empty.ok, false); assert.match(empty.skip, /not enough public details/);
  assert.equal((await (await f.post('/api/system/prospects/site-demo', { id: 'node/10' })).json()).reused, true);
  // Sent 4 days ago, preview made before the send and opened once: a website follow-up.
  const old = new Date(Date.now() - 5 * 86400000).toISOString();
  f.env.DB.raw.prepare(`UPDATE prospect_demos SET created_at = ? WHERE prospect_id = 'node/10'`).run(old);
  f.env.DB.raw.prepare(`UPDATE prospects SET status = 'SENT', sent_at = ? WHERE id = 'node/10'`).run(new Date(Date.now() - 4 * 86400000).toISOString());
  await f.get(new URL(rebuilt.url).pathname);
  const list = await (await f.post('/api/system/prospects/followups', {})).json();
  const item = list.prospects.find((p) => p.id === 'node/10');
  assert.equal(item.kind, 'opened'); assert.equal(item.demo_kind, 'website'); assert.equal(item.url, rebuilt.url);
});

test('Customize: "Logo background" and the logo measurement are kept and reach the designs', async () => {
  const { logoBgSelect } = await import('./src/marketing/logo-measure.js');
  assert.match(logoBgSelect('dark'), /<option value="dark" selected>Dark badge<\/option>/);
  assert.match(logoBgSelect(), /<option value="auto" selected>Automatic<\/option>/);
});

test('website previews: one reminder about 2 days in, skipped once a paid order uses the preview', async (t) => {
  const made = async () => {
    const f = setup();
    stubApis(t);
    const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: "Sal's Pizza", phone: '(415) 555-0100' })).json();
    const created = Date.parse(f.env.DB.raw.prepare(`SELECT created_at FROM website_previews WHERE token = ?`).get(out.token).created_at);
    return { f, token: out.token, created };
  };
  const { f, token, created } = await made();
  const sent = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input?.url || input) === 'https://api.resend.com/emails') { sent.push(JSON.parse(init.body)); return Response.json({ id: 'em_r' }); }
    return original(input, init);
  };
  t.after(() => { globalThis.fetch = original; });
  assert.deepEqual(await runWebsitePreviewReminders(f.env, { now: created + 30 * 3600000, force: true }), [], 'not on day 1');
  assert.deepEqual(await runWebsitePreviewReminders(f.env, { now: created + 47 * 3600000, force: true }), [token]);
  const mail = sent.find((e) => /website preview ends/.test(e.subject));
  assert.ok(mail && [].concat(mail.to).includes('owner@pizza.example'));
  assert.match(mail.html, new RegExp(`/api/website-preview/view/${token}/d/`));
  assert.match(mail.html, /Sal&#039;s Pizza&#039;s website preview ends soon/);
  assert.doesNotMatch(mail.html, /&amp;#039;|&amp;amp;/, 'no double escaping');
  assert.deepEqual(await runWebsitePreviewReminders(f.env, { now: created + 50 * 3600000, force: true }), [], 'only once');

  // Not on the hour tick, and not at night.
  const g = await made();
  let at = g.created + 47 * 3600000;
  // The first daytime hour (10 am to 5 pm Pacific) from 47 hours in. Waiting for noon could land past 69 hours when the
  // test runs mid-afternoon Pacific, and by then the preview is too close to its end for a reminder.
  const ptHour = (ms) => Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Los_Angeles' }).format(new Date(ms)));
  while (ptHour(at) < 10 || ptHour(at) > 17) at += 3600000;
  at -= new Date(at).getUTCMinutes() * 60000;
  assert.deepEqual(await runWebsitePreviewReminders(g.f.env, { now: at }), [], 'not at :00 (the menu reminders run then)');
  assert.deepEqual(await runWebsitePreviewReminders(g.f.env, { now: at + 30 * 60000 }), [g.token], 'at :30');

  // Bought from this preview: no reminder, marked so it isn't checked again.
  const h = await made();
  h.f.env.DB.raw.exec(`PRAGMA foreign_keys = OFF`);
  h.f.env.DB.raw.prepare(`INSERT INTO orders (id, created_at, updated_at, customer_id, status, subtotal_cents, total_cents, payment_status) VALUES ('o9', 'x', 'x', 'c', 'PAID', 0, 0, 'PAID')`).run();
  h.f.env.DB.raw.prepare(`INSERT INTO order_items (id, order_id, offer_id, offer_version_id, unit_price_cents, line_total_cents, metadata_json) VALUES ('i9', 'o9', 'x', 'x', 0, 0, ?)`).run(JSON.stringify({ offer_code: 'SITE_FILES', site_preview: h.token, site_design: 'bistro' }));
  assert.deepEqual(await runWebsitePreviewReminders(h.f.env, { now: h.created + 47 * 3600000, force: true }), []);
  assert.ok(h.f.env.DB.raw.prepare(`SELECT reminder_sent_at FROM website_previews WHERE token = ?`).get(h.token).reminder_sent_at);
});

test('the app reads a site preview\'s designs, buttons and Customize fields, and its Customize gets a JSON answer', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza', phone: '(415) 555-0100' })).json();
  const state = await (await f.get(`/api/website-preview/state/${out.token}`)).json();
  assert.equal(state.ok, true);
  assert.equal(state.designs.length, 12);
  assert.equal(state.designs[0].key, 'bistro');
  assert.match(state.designs[0].choose_url, /service=sitefiles&wpreview=[a-f0-9]{36}&design=bistro$/);
  assert.equal(state.next_label, 'Generate site');
  assert.equal(state.choose_label, 'Choose this site: $299');
  const names = state.customize.fields.filter((x) => x.name).map((x) => x.name);
  for (const n of ['logo', 'photos', 'brand', 'motto', 'about', 'phone', 'hours', 'instagram', 'order_url', 'order_label']) assert.ok(names.includes(n), n);
  assert.equal(state.customize.fields.find((x) => x.name === 'phone').value, '(415) 555-0100');
  const form = new FormData();
  form.set('design', 'night'); form.set('motto', 'Slices till late');
  const res = await f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: form, headers: { Accept: 'application/json' } });
  assert.deepEqual(await res.json(), { ok: true, design: 'night', url: `https://menu-made.com/api/website-preview/view/${out.token}/d/night/index.html` });
  const send = (fields) => { const b = new FormData(); for (const [k, v] of Object.entries({ design: 'night', ...fields })) b.set(k, v); return f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: b, headers: { Accept: 'application/json' } }); };
  const refused = await send({ email: 'not an email' });
  assert.equal(refused.status, 400);
  const why = await refused.json(); assert.equal(why.ok, false); assert.equal(why.field, 'email', 'the form is told which field to show it at');
  assert.equal((await (await send({ order_url: 'nonsense' })).json()).field, 'order_url');
  assert.equal((await (await send({ logo: new File([JPG.slice(4)], 'x.png', { type: 'image/png' }) })).json()).field, 'logo');
  // Links typed without https:// are fine, and a logo can be taken out again (Dec 27, 2026).
  assert.equal((await (await send({ order_url: 'doordash.com/store/sample', logo: new File([PNG], 'l.png', { type: 'image/png' }) })).json()).ok, true);
  const stored = async () => JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text()).site;
  assert.equal((await stored()).order_url, 'https://doordash.com/store/sample');
  const logoField = async () => (await f.get(`/api/website-preview/state/${out.token}`).then((r) => r.json())).customize.fields.find((x) => x.name === 'logo');
  assert.match((await logoField()).current, /\/d\/bistro\/img\/logo\.png\?v=\d+$/);
  assert.equal((await logoField()).remove, 'remove_logo');
  assert.equal((await (await send({ remove_logo: '1' })).json()).ok, true);
  assert.equal((await stored()).logo, undefined);
  // The panel's live view (Dec 27, 2026): the page on screen with the form's values, nothing stored or counted.
  const before = await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text();
  const draft = async (fields, page) => { const b = new FormData(); for (const [k, v] of Object.entries({ design: 'night', ...fields })) b.set(k, v); return (await f.call(`/api/website-preview/customize/${out.token}?draft=1&page=${page}`, { method: 'POST', body: b })).json(); };
  const seen = await draft({ motto: 'Late <b>slices</b>', brand: '#12ab34', use_brand: '1', order_url: 'half a li', phone: '(415) 555-0199', logo_new: 'image/png', photos_new: '2' }, 'contact.html');
  assert.equal(seen.ok, true); assert.match(seen.html, /555-0199/, 'the rest shows while a link is half typed'); assert.match(seen.html, /#12ab34/i);
  assert.match(seen.html, /img\/mm-draft-logo\.png/); assert.match(seen.html, /NOT%20LIVE/, 'watermarked like every preview'); assert.match(seen.html, /\.mm-spot-btn \{ display: none/);
  assert.match((await draft({ photos_new: '2' }, 'index.html')).html, /img\/mm-draft-photo-1\.jpg/);
  const shown = (await draft({ motto: 'Late <b>slices</b>' }, '../../data.json')).html; assert.match(shown, /Late &lt;b&gt;slices/, 'an unknown page is Home, and typed text is only text');
  assert.equal(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text(), before, 'nothing stored');
  assert.equal((await logoField()).current, undefined);
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/night/index.html`)).text(), /function customizePanel\(\)/, 'the page carries the Customize script');
  assert.match(await (await f.get(`/api/website-preview/view/${out.token}/d/night/index.html`)).text(), /mm-framed \.mm-preview, \.mm-framed \.mm-gen/);
  assert.equal((await f.get(`/api/website-preview/state/${out.token}`).then((r) => r.json())).customize.fields.find((x) => x.name === 'motto').value, 'Slices till late');
});

test('their current website: its logo, own photos, color, social and order links are in all nine designs from the start', async (t) => {
  const f = setup();
  stubApis(t);
  const jpg = new Uint8Array(5000); jpg.set([0xff, 0xd8, 0xff]);
  const logo = new Uint8Array(400); logo.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let asked = null;
  const siteLook = async (url) => { asked = url; return {
    logo: { bytes: logo, type: 'image/png' },
    photos: [{ bytes: jpg, type: 'image/jpeg' }, { bytes: jpg, type: 'image/jpeg' }],
    brand: '#8b1e2d',
    links: { instagram: 'https://www.instagram.com/samplepizza/', yelp: 'https://www.yelp.com/biz/sample-pizza', order_url: 'https://order.toasttab.com/online/sample', order_label: 'Order online' }
  }; };
  const request = new Request('https://menu-made.com/api/website-preview/create', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id: await f.upload({ email: 'look@pizza.example' }), email: 'look@pizza.example', business: 'Sample Pizza', website: 'pizza.example' }) });
  const out = await (await handleWebsitePreviewCreate(request, f.env, { deps: { siteLook } })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(asked, 'pizza.example');
  const data = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(data.site.logo.path, 'img/logo.png');
  assert.deepEqual(data.site.photos.map((p) => p.path), ['img/photo-1.jpg', 'img/photo-2.jpg'], 'their photos, not sample mood photos');
  assert.equal(data.site.brand, '#8b1e2d');
  assert.equal(data.site.instagram, 'https://www.instagram.com/samplepizza/');
  assert.equal(data.site.order_url, 'https://order.toasttab.com/online/sample');
  for (const key of ['bistro', 'night', 'farmhouse']) {
    const html = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/index.html`)).text();
    assert.ok(html.includes('img/logo.png'), `${key}: their logo`);
  }
  const all = (await Promise.all(['bistro', 'farmhouse'].map(async (k) => (await f.get(`/api/website-preview/view/${out.token}/d/${k}/index.html`)).text()))).join('');
  assert.ok(all.includes('img/photo-1.jpg'), 'their photo is on the page');
  assert.ok(all.includes('order.toasttab.com/online/sample'), 'their order link');
  assert.ok((await f.get(`/api/website-preview/view/${out.token}/d/bistro/img/logo.png`)).ok, 'the logo is served');
  // Customize with one photo of their own: it goes first, and the two from their website stay (owner, Dec 2, 2026).
  const form = new FormData();
  form.set('design', 'bistro');
  form.append('photos', new File([PNG], 'mine.png', { type: 'image/png' }));
  const res = await f.call(`/api/website-preview/customize/${out.token}`, { method: 'POST', body: form });
  assert.equal(res.status, 303);
  const after = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.deepEqual(after.site.photos.map((p) => p.path), ['img/photo-3.png', 'img/photo-1.jpg', 'img/photo-2.jpg'], 'new photo first, the website photos kept');
  assert.ok((await f.get(`/api/website-preview/view/${out.token}/d/bistro/img/photo-1.jpg`)).ok, 'the website photo is still served');
  const pages = (await Promise.all(['about', 'contact'].map(async (p) => (await f.get(`/api/website-preview/view/${out.token}/d/farmhouse/${p}.html`)).text()))).join('');
  assert.ok(pages.includes('img/photo-1.jpg') || pages.includes('img/photo-2.jpg'), 'the inner pages still use the website photos');
});

test('no menu: a bar is built from its website with private events up front, no menu page, and the website is required', async (t) => {
  const f = setup();
  const calls = stubApis(t, { pageFacts: { about: 'Neighborhood bar for private parties, catered events and buyouts.', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: 'Thu-Sat: 6pm-2am', offerings: '' } });
  const missing = await f.create({ no_menu: true, email: 'bar@pizza.example', business: 'Sample Bar' });
  assert.equal(missing.status, 400);
  const out = await (await f.create({ no_menu: true, email: 'bar@pizza.example', business: 'Sample Bar', website: 'https://pizza.example/' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(calls.menu, 0, 'no menu read');
  for (const key of ['bistro', 'studio', 'farmhouse', 'lounge', 'neon']) {
    const home = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/index.html`)).text();
    assert.equal((home.match(/<h3[^>]*>Private events<\/h3>/g) || []).length, 1, `${key}: one private events block on Home`);
    assert.doesNotMatch(home, /href="menu\.html"/, `${key}: no menu link`);
    const contact = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/contact.html`)).text();
    assert.match(contact, /Private events/, `${key}: private events on Contact`);
  }
  const bistro = await (await f.get(`/api/website-preview/view/${out.token}/d/bistro/index.html`)).text();
  assert.match(bistro, /class="mm-events-go" href="contact\.html">Plan an event/);
  const row = f.env.DB.raw.prepare(`SELECT request_id, ip_hash FROM website_previews WHERE token = ?`).get(out.token);
  assert.equal(row.request_id, null);
  assert.ok(row.ip_hash.length === 64, 'the connection is hashed for the daily limit');
});

test('general mode (rep only): a business that is not food or drink gets its site from its website, its offerings under their own heading (owner, Dec 5, 2026)', async (t) => {
  const f = setup();
  f.env.PRODUCTION_RUNNER_SECRET = 'test-secret';
  const { signLinkToken } = await import('./src/lib/links.js');
  const rep = await signLinkToken(f.env, { kind: 'menu-rep', id: 'owner', ttlDays: 1 });
  const calls = stubApis(t, { pageFacts: { about: 'A welcoming congregation in San Francisco.', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: 'Fri: 7pm Shabbat services', offerings: '# Programs\nShabbat services | Friday evenings |\nHebrew school | Sunday mornings |', offer_label: 'programs', business_type: 'synagogue' } });
  // Without rep mode, "kind" is ignored: it is the food generator, which needs a menu.
  assert.equal((await f.create({ kind: 'services', email: 'a@b.example', business: 'Sample Shul', website: 'https://pizza.example/' })).status, 400);
  const out = await (await f.create({ kind: 'services', rep, email: 'rep@pizza.example', business: 'Sample Shul', website: 'https://pizza.example/' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(calls.menu, 0, 'no menu read');
  const data = JSON.parse(await (await f.env.ASSETS.get(`website-previews/${out.token}/data.json`)).text());
  assert.equal(data.site.kind, 'services');
  assert.equal(data.site.offer_label, 'Programs');
  for (const key of ['bistro', 'trattoria', 'taproom', 'lounge', 'neon', 'pop']) {
    const home = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/index.html`)).text();
    const page = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/menu.html`)).text();
    assert.match(page, /Hebrew school/, `${key}: the programs page`);
    assert.match(home + page, />Programs</, `${key}: headed Programs`);
    assert.doesNotMatch(home + page, /drink responsibly|<h3>Private events|Cocktails|Pull up|>Menu</, `${key}: no food or bar words`);
  }
});

test('full site (rep mode, Dec 5; every visitor Dec 8, 2026): every page in their menu is planned, read a few at a time and built in all 12 designs (owner, Dec 5, 2026)', async (t) => {
  const f = setup();
  f.env.PRODUCTION_RUNNER_SECRET = 'test-secret';
  const { signLinkToken } = await import('./src/lib/links.js');
  const rep = await signLinkToken(f.env, { kind: 'menu-rep', id: 'owner', ttlDays: 1 });
  const home = '<html><body><header><nav><a href="/">Home</a><a href="/membership">Membership</a><a href="/school">Religious School</a><a href="/holidays">High Holy Days</a><a href="/shop">Gift Shop</a><a href="/login">Sign in</a><a href="/contact">Contact</a></nav></header><main><h1>Sample Shul</h1><p>A warm congregation in San Francisco. Call (415) 555-0100. 1 Main St, San Francisco.</p></main></body></html>';
  stubApis(t, { site: home, pageFacts: { about: 'A warm congregation.', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: '', offerings: '', offer_label: '', business_type: 'synagogue' } });
  const out = await (await f.create({ kind: 'services', rep, email: 'rep@pizza.example', business: 'Sample Shul', website: 'https://pizza.example/' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  // The full-site steps: their pages and the two AI calls (the plan, then one per page).
  const pages = { '/membership': 'Membership. Join us. Family membership for two adults and children. <a href="https://pizza.example/join">Join now</a>', '/school': 'Religious School meets on Sundays from 9 to 12 for kindergarten through 7th grade.', '/holidays': 'High Holy Days services: Rosh Hashanah and Yom Kippur. Tickets are free for members.', '/shop': '' };
  let planCalls = 0, pageCalls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input?.url || input);
    if (url === 'https://api.anthropic.com/v1/messages') {
      const body = JSON.parse(init.body);
      const tool = body.tools[0].name;
      const reply = (input) => Response.json({ model: 'claude-test', content: [{ type: 'tool_use', name: tool, input }], usage: { input_tokens: 1, output_tokens: 1 } });
      if (/plan the rebuild/.test(body.system)) {
        planCalls++;
        return reply({ groups: [{ label: 'About Us', pages: [{ title: 'Membership', url: 'https://pizza.example/membership' }] }, { label: 'Learn', pages: [{ title: 'Religious School', url: 'https://pizza.example/school' }, { title: 'High Holy Days', url: 'https://pizza.example/holidays' }, { title: 'Gift Shop', url: 'https://pizza.example/shop' }, { title: 'Made up', url: 'https://evil.example/x' }] }] });
      }
      pageCalls++;
      const text = JSON.stringify(body.messages);
      if (/Membership/.test(text)) return reply({ title: 'Membership', intro: 'Join us.', blocks: [{ heading: 'Memberships', text: 'Everyone is welcome.', items: [{ name: 'Family', detail: 'Two adults and children' }], links: [{ label: 'Join now', url: 'https://pizza.example/join' }, { label: 'Made up', url: 'https://evil.example/pay' }, { label: 'Log in', url: 'https://pizza.example/join' }] }] });
      if (/Religious School/.test(text)) return reply({ title: 'Religious School', intro: '', blocks: [{ heading: 'When', text: 'Sundays 9 to 12, K to 7th grade.', items: [], links: [] }] });
      return reply({ title: 'High Holy Days', intro: 'Rosh Hashanah and Yom Kippur.', blocks: [{ heading: 'Tickets', text: 'Free for members.', items: [], links: [] }] });
    }
    if (url === 'https://api.resend.com/emails') return Response.json({ id: 'em_1' });
    if (url.startsWith('https://pizza.example')) {
      const path = new URL(url).pathname;
      if (path === '/') return new Response(home, { headers: { 'Content-Type': 'text/html' } });
      if (path in pages) return new Response(`<html><body><nav><a href="/">Home</a></nav><main>${pages[path]}</main><footer>Footer text</footer></body></html>`, { headers: { 'Content-Type': 'text/html' } });
      return new Response('', { status: 404 });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  t.after(() => { globalThis.fetch = original; });
  const step = (body) => f.call(`/api/website-preview/fullsite/${out.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await step({ website: 'https://pizza.example/' })).status, 403, 'a rep preview needs rep mode');
  let answer = await (await step({ rep, website: 'https://pizza.example/' })).json();
  assert.deepEqual([answer.stage, answer.total], ['planned', 4], 'the made-up address is dropped');
  for (let i = 0; i < 5 && answer.stage !== 'finished'; i++) answer = await (await step({ rep })).json();
  assert.equal(answer.stage, 'finished', JSON.stringify(answer));
  assert.deepEqual([answer.done, answer.failed], [3, ['Gift Shop']], 'an empty page is reported, not built');
  assert.equal(planCalls, 1);
  assert.equal(pageCalls, 3);
  for (const key of ['bistro', 'neon', 'coastal']) {
    const page = await (await f.get(`/api/website-preview/view/${out.token}/d/${key}/p-membership.html`)).text();
    assert.match(page, /<h1 class="mm-page-title">Membership<\/h1>/, key);
    assert.match(page, /href="https:\/\/pizza\.example\/join" rel="noopener">Join now/);
    assert.doesNotMatch(page, /evil\.example|Footer text/, 'only links from the page; not their footer');
    assert.match(page, /class="mm-dd"><a href="p-religious-school\.html"/, 'Learn is a dropdown');
    assert.match(page, /<nav class="mm-sitemap"[\s\S]*p-high-holy-days\.html/, 'every page in the footer');
    assert.match(page, /Choose this site: \$449</, '$299 + 3 extra pages at $50 (owner, Dec 8, 2026)');
    assert.doesNotMatch(page, /Log in</, 'no sign-in links');
    assert.doesNotMatch(page, /class="pb-img"/, 'their own pages start plain');
    const top = /<nav[\s\S]*?<\/nav>/.exec(page)?.[0] || '';
    assert.match(top, /About Us<\/a><span class="mm-dd-pop"><span class="mm-dd-list"><a href="about\.html">About<\/a><a (aria-current="page" )?href="p-membership\.html">/, `${key}: About sits in their About Us dropdown`);
  }
  assert.equal((await f.get(`/api/website-preview/view/${out.token}/d/bistro/p-gift-shop.html`)).status, 410, 'no page for one that could not be read');
  const handoff = await (await f.get(`/api/website-preview/handoff/${out.token}`)).json();
  assert.deepEqual([handoff.extra_pages, handoff.extra_page_cents], [3, 5000], 'the Start page charges the extra pages');
  // Checkout: $299 + 3 x $50 on the Your Website line.
  let stripeBody = '';
  const before = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input?.url || input).startsWith('https://api.stripe.com')) { stripeBody = String(init?.body || ''); return Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/cs_test_1' }); }
    return before(input, init);
  };
  f.env.STRIPE_SECRET_KEY_TEST ||= 'sk_test_placeholder';
  const { readFileSync } = await import('node:fs');
  f.env.DB.raw.exec(readFileSync(new URL('./migrations/0041_site_files.sql', import.meta.url), 'utf8'));
  const paid = await f.call('/api/create-checkout-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ key: 'SITE_FILES', qty: 1 }], site_choice: { token: out.token, design: 'bistro' }, customer: { name: 'Test Buyer', business: 'Sample Shul', email: 'buyer@pizza.example' } }) });
  const paidOut = await paid.json();
  assert.equal(paidOut.ok, true, JSON.stringify(paidOut));
  const line = new URLSearchParams(stripeBody);
  assert.equal(line.get('line_items[0][price_data][unit_amount]'), '44900');
  assert.match(line.get('line_items[0][price_data][product_data][name]'), /full site \(\+3 extra pages at \$50\)/);
});

test('full site for every visitor (owner, Dec 8, 2026): a public preview plans its own full site once, no rep needed', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  const res = await f.call(`/api/website-preview/fullsite/${out.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
  assert.notEqual(res.status, 403, 'not refused for lacking rep mode');
  const answer = await res.json();
  assert.match(String(answer.error || ''), /website/i, 'with no website it asks for one');
  assert.equal((await f.call('/api/website-preview/fullsite/' + 'a'.repeat(36), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 410, 'an unknown preview is refused');
});

test('a website that turns away plain requests (406) is read in the browser instead (Am Tikvah, Dec 5, 2026)', async (t) => {
  const f = setup();
  const calls = stubApis(t, { siteStatus: 406 });
  let opened = 0;
  f.env.BROWSER = { quickAction: async (action, o) => { opened++; return new Response(JSON.stringify({ result: `<html><body><h1>Sample Bar</h1><p>${'Neighborhood bar on Main St with a pool table, darts and a jukebox. '.repeat(4)}Call (415) 555-0100.</p></body></html>` })); } };
  const out = await (await f.create({ no_menu: true, email: 'bar@pizza.example', business: 'Sample Bar', website: 'https://pizza.example/' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.ok(opened >= 1, 'the browser opened the page');
  assert.ok(calls.facts >= 1, 'its text was read');
});

test('a menu link that turns out to have no menu items still builds the site from the website (Dec 5, 2026)', async (t) => {
  const f = setup();
  stubApis(t, { menu: { sections: [] } });
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza', website: 'https://pizza.example/' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
});

test('private events: in every design when the business takes them, in none when it does not (owner, Dec 4, 2026)', async () => {
  const { buildDesignSite, DESIGN_KEYS } = await import('./src/producers/website/templates/index.js');
  const copy = { tagline: 'Pints', intro: 'A pub.', about: ['Since 1990.'], meta_description: 'x' };
  const base = { name: 'Sample Pub', kind: 'restaurant', offerings: '# Drinks\nGuinness | | $8', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: 'Mon: 4pm-2am', email: '', brand: '', logo: null, photos: [] };
  const book = 'https://app.perfectvenue.com/venues/sample-pub/hello';
  for (const key of DESIGN_KEYS) {
    const off = Object.values(buildDesignSite(base, copy, key)).join('');
    assert.doesNotMatch(off, /Private events|Plan an event|Throw a party/, `${key}: a menu and no events means no events button`);
    const on = buildDesignSite({ ...base, events: true, events_url: book }, copy, key);
    assert.equal((on['index.html'].match(/<h3>Private events<\/h3>/g) || []).length, 1, `${key}: events on Home`);
    assert.match(on['contact.html'], /Private events/, `${key}: events on Contact`);
    assert.ok(on['index.html'].includes(`href="${book}" rel="noopener">Plan an event`), `${key}: Plan an event opens their booking page`);
  }
});

test('social icons show once per page, in the footer on every page; no Follow line in Contact', async () => {
  const { buildDesignSite } = await import('./src/producers/website/templates/index.js');
  const site = { name: 'Sample Bar', kind: 'restaurant', offerings: '', phone: '(415) 555-0100', address: '1 Main St, San Francisco', hours: 'Thu-Sat: 6pm-2am', email: '', brand: '', logo: null, photos: [], instagram: 'https://www.instagram.com/samplebar/', facebook: 'https://www.facebook.com/samplebar' };
  for (const key of ['neon', 'lounge', 'bistro', 'studio']) {
    const files = buildDesignSite(site, COPY, key);
    for (const file of ['index.html', 'about.html', 'contact.html']) {
      const html = files[file];
      assert.equal((html.match(/instagram\.com\/samplebar/g) || []).length, 1, `${key} ${file}: Instagram once`);
      assert.match(html, /class="foot-social"/, `${key} ${file}: in the footer`);
      assert.doesNotMatch(html, />Follow</, `${key} ${file}: no Follow line`);
    }
  }
});

test('edit text (owner, Dec 8, 2026): each area of the preview has an Edit text button; the words change every design, the small wording only this one', async (t) => {
  const f = setup();
  stubApis(t);
  const out = await (await f.create({ request_id: await f.upload(), email: 'owner@pizza.example', business: 'Sample Pizza' })).json();
  assert.equal(out.ok, true, JSON.stringify(out));
  const view = async (key, page = 'index.html') => (await f.get(`/api/website-preview/view/${out.token}/d/${key}/${page}`)).text();
  const neon = await view('neon');
  assert.match(neon, /id="mm-txt"/, 'the editor is on the page');
  assert.match(neon, /data-t="lit:See the menu"/, 'small wording is marked');
  const post = (body) => f.call(`/api/website-preview/text/${out.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const res = await (await post({ design: 'neon', fields: { tagline: 'Fresh <cakes> daily', 'head:about': 'Our story', 'lit:See the menu': 'See our cakes', 'lit:Not a label': 'x', drink_note: false } })).json();
  assert.equal(res.ok, true, JSON.stringify(res));
  const after = await view('neon');
  assert.match(after, /Fresh &lt;cakes&gt; daily/, 'the line under the name, escaped');
  assert.match(after, /data-t="lit:See the menu"[^>]*>See our cakes</, 'this design\'s button wording');
  assert.match(await view('neon', 'about.html'), /<h2>Our story<\/h2>/, 'the About heading');
  const lounge = await view('lounge');
  assert.match(lounge, /Fresh &lt;cakes&gt; daily/, 'the business\'s words reach every design');
  assert.doesNotMatch(lounge, /See our cakes/, 'small wording stays in its own design');
  assert.doesNotMatch(after.replace(/<dialog[\s\S]*?<\/dialog>/g, '').replace(/<script>[\s\S]*?<\/script>/g, ''), /Please drink responsibly/, 'the drink note is off');
  assert.equal((await (await post({ design: 'neon', fields: { name: '  ' } })).json()).ok, false, 'the name can\'t be blank');
  assert.equal((await (await post({ design: 'nope', fields: { tagline: 'x' } })).json()).ok, false, 'an unknown design is refused');
});
