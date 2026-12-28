// The pictures on the Pricing page (assets/plans/*.webp): what each plan really makes, drawn by the system's own code
// for the sample cafe in the Corner Café design (owner, Dec 28, 2026). Re-run after a menu format changes:
//   cd booking-api && npm ci && cd .. && node --no-warnings tools/plan-pictures/make.mjs
// Needs Google Chrome (or Playwright's Chromium), pdftoppm and Python with Pillow. QR codes open /sample-menu.
import { writeFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildDesignedMenuHtml } from '../../booking-api/src/producers/menu-qr/design.js';
import { designStyle } from '../../booking-api/src/producers/menu-qr/menu-designs.js';
import { buildPrintHtml } from '../../booking-api/src/producers/menu-qr/print-html.js';
import { buildTvMenuHtml, qrModulesToSvg } from '../../booking-api/src/producers/menu-qr/tv-menu.js';
import { translateMenuHtml } from '../../booking-api/src/producers/menu-qr/translate.js';
import { parseMenuHtml } from '../../booking-api/src/producers/menu-care/menu-edit.js';
import { SAMPLE, SAMPLE_MENU, SAMPLE_TRANSLATIONS } from '../howto-videos/sample.mjs';
import { chromium } from '../howto-videos/pw.mjs';

const ROOT = new URL('../../', import.meta.url).pathname, OUT = join(ROOT, 'assets/plans');
const QRCode = createRequire(join(ROOT, 'booking-api/package.json'))('qrcode');
const KEY = 'corner', URL_ = 'https://menu-made.com/sample-menu';
const dir = mkdtempSync(join(tmpdir(), 'plans-')); mkdirSync(OUT, { recursive: true });
const qrSvg = qrModulesToSvg(QRCode.create(URL_, { errorCorrectionLevel: 'M' }).modules);
const build = (menu) => buildDesignedMenuHtml({ businessName: SAMPLE.business, menu, style: designStyle(KEY, menu) });
const edit = (fn) => ({ ...SAMPLE_MENU, sections: SAMPLE_MENU.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, ...(fn(i) || {}) })) })) });
const page = build(SAMPLE_MENU);
const spanish = translateMenuHtml(page, { lang: 'es', chosen: ['es', 'zh-Hans', 'fr'], row: { strings: { es: SAMPLE_TRANSLATIONS.Spanish } }, hostedUrl: URL_ });
const changed = build(edit((i) => (i.name === 'Turkey Club' ? { price: '16' } : i.name === 'Grilled Cheese' ? { sold_out: true } : null)));
const TAGS = { 'Buttermilk Pancakes': ['V', 'MI', 'EG', 'WH'], 'Avocado Toast': ['VG', 'WH'], 'Veggie Omelet': ['V', 'EG', 'MI', 'WH'], 'Breakfast Burrito': ['EG', 'MI', 'WH'], 'Turkey Club': ['WH', 'EG'], 'Caprese Panini': ['V', 'MI', 'WH'], 'Grilled Cheese': ['V', 'MI', 'WH'], 'Harvest Salad': ['V', 'TN', 'MI', 'GF'], 'Chicken Caesar': ['MI', 'FI', 'WH'], Latte: ['MI'] };
const allergy = build({ ...edit((i) => ({ tags: TAGS[i.name] || [] })), allergens_checked: '2026-12-28' });

const browser = await chromium.launch();
const file = (n) => join(dir, n);
async function shot(name, html, width, height, before) {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1 });
  await p.setContent(html, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  if (before) { await p.evaluate(before); await p.waitForTimeout(250); }
  await p.screenshot({ path: file(name) }); await p.close();
}
async function pdf(name, format) {
  const p = await browser.newPage(); await p.setContent(buildPrintHtml(format, { pageHtml: page, qrSvg, qrUrl: URL_ }), { waitUntil: 'load' }); await p.waitForTimeout(500);
  writeFileSync(file(`${name}.pdf`), await p.pdf({ printBackground: true, preferCSSPageSize: true })); await p.close();
  execFileSync('pdftoppm', ['-r', '110', '-png', file(`${name}.pdf`), file(name)], { stdio: 'ignore' });
}
await shot('phone.png', page, 390, 800); await shot('spanish.png', spanish, 390, 800);
await shot('changed.png', changed, 390, 800, () => { const h = [...document.querySelectorAll('h2')].find((x) => /Sandwiches/.test(x.textContent)); scrollTo(0, h.getBoundingClientRect().top + scrollY - 96); });
await shot('allergy.png', allergy, 390, 800, () => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); });
await shot('tv.png', buildTvMenuHtml({ ...parseMenuHtml(page), qrSvg, page: 1 }).html, 1280, 720);
await pdf('print', 'print.pdf'); await pdf('tri', 'tri-fold.pdf'); await pdf('tent', 'table-tent.pdf');
// The table tent is one sheet folded in the middle: its lower half is the side a guest sees.
execFileSync('python3', ['-c', 'import sys;from PIL import Image;i=Image.open(sys.argv[1]);i.crop((0,i.height//2,i.width,i.height)).save(sys.argv[2])', file('tent-1.png'), file('tent.png')]);

// The buyer's own app (app-shell/www), with the sample cafe's content: Home, Menu and Rewards.
const APP = { ok: true, name: SAMPLE.business, address: '48 Sample Street, San Francisco', brand_color: '#17635c', tel: '4155550142', map_url: 'https://example.com', order_url: 'https://example.com',
  specials: 'Pumpkin pancakes with maple butter, all week.', hours: [{ day: 'Mon to Fri', time: '7am - 4pm' }, { day: 'Sat and Sun', time: '8am - 3pm' }],
  menu: SAMPLE_MENU.sections, loyalty: { enabled: true, goal: 10, reward: 'a free latte' } };
for (const tab of ['home', 'menu', 'rewards']) {
  const p = await browser.newPage({ viewport: { width: 390, height: 790 }, deviceScaleFactor: 2 });
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url()), json = (o) => r.fulfill({ json: o, headers: { 'access-control-allow-origin': '*' } });
    if (u.pathname === '/config.json') return json({ app_name: SAMPLE.business, brand_color: '#17635c', api_base: 'http://app.test/api' });
    if (u.pathname === '/api/content') return json(APP);
    if (u.pathname === '/api/loyalty') return json({ ok: true, card: { points: 7, goal: 10, can_redeem: false } });
    if (u.host !== 'app.test') return r.abort();
    const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    try { return r.fulfill({ body: readFileSync(join(ROOT, 'app-shell/www', f)), contentType: { html: 'text/html', js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] }); } catch { return r.fulfill({ status: 404, body: '' }); }
  });
  await p.goto('http://app.test/'); await p.waitForTimeout(1800);
  if (tab !== 'home') { await p.click(`#t-${tab}`); await p.waitForTimeout(500); }
  await p.screenshot({ path: file(`app-${tab}.png`) }); await p.close();
}
for (const k of ['pop', 'coastal', 'neon']) execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2])', join(ROOT, `assets/designs/${k}-desktop.webp`), file(`site-${k}.png`)]);

const img = (n, css, cls = '') => `<img class="${cls}" src="${n}" style="${css}">`;
const phone = (n, css, w = 214) => `<div class="phone" style="width:${w}px;height:${Math.round(w * 2.03)}px;${css}"><img src="${n}"></div>`;
const tv = (css, w) => `<div class="tv" style="width:${w}px;${css}"><img src="tv.png"></div>`;
const tent = (css, w) => `<div class="tentbox" style="width:${w}px;${css}"><img src="tent.png"></div>`;
// A tri-fold standing open: its three inside panels, each turned a little.
const tri = (css, w) => { const third = Math.round(w / 3), h = Math.round(w * 8.5 / 11); return `<div class="tri" style="width:${w}px;height:${h}px;${css}">${[0, 1, 2].map((i) => `<i style="width:${third}px;background:url(tri-2.png) ${-third * i}px 0/${w}px ${h}px;transform:skewY(${i === 1 ? 4 : -4}deg)"></i>`).join('')}</div>`; };
const bubble = (who, text, css) => `<div class="bubble ${who}" style="${css}">${text}</div>`;
const S = {
  plus: tv('left:60px;top:44px', 610) + img('print-1.png', 'right:70px;top:150px;width:260px;transform:rotate(5deg)', 'sheet') + phone('phone.png', 'left:190px;top:206px', 178),
  pro: tri('left:44px;top:74px', 520) + phone('spanish.png', 'right:76px;top:58px;transform:rotate(4deg)', 196) + tent('left:226px;top:366px', 300),
  max: phone('changed.png', 'left:112px;top:62px;transform:rotate(-3deg)', 236) + bubble('you', 'Turkey Club is $16 now, and we’re out of Grilled Cheese.', 'right:66px;top:96px;width:392px') + bubble('us', 'Done. It’s live on your menu.', 'right:126px;top:264px;width:332px') + `<div class="reply" style="right:66px;top:384px;width:392px"><b>★★★★★</b><span>Reply posted</span><p>Thank you! See you next Sunday.</p></div>`,
  tv: tv('left:90px;top:62px', 700) + '<div class="leg" style="left:350px;top:476px"></div>',
  print: img('print-1.png', 'left:250px;top:26px;width:400px;transform:rotate(-2deg)', 'sheet'),
  menu: phone('phone.png', 'left:186px;top:50px', 246) + `<div class="qr" style="right:170px;top:170px">${qrSvg}<em>Scan for our menu</em></div>`,
  allergy: phone('allergy.png', 'left:317px;top:50px', 246),
  languages: phone('spanish.png', 'left:196px;top:62px;transform:rotate(-4deg)', 226) + phone('phone.png', 'right:196px;top:62px;transform:rotate(4deg)', 226),
  trifold: tri('left:110px;top:74px', 660),
  tent: tent('left:180px;top:112px', 520)
};
// The same things one by one, for the floating layers on the Services page (assets/layers/*.webp, cropped to size).
const web = (k) => `<div class="web" style="left:110px;top:60px"><b></b><img src="site-${k}.png"></div>`;
const L = {
  tv: tv('left:90px;top:62px', 700), print: img('print-1.png', 'left:260px;top:40px;width:370px', 'sheet'), phone: phone('phone.png', 'left:310px;top:40px', 240),
  qr: `<div class="qr" style="left:300px;top:120px">${qrSvg}<em>Scan for our menu</em></div>`,
  changed: phone('changed.png', 'left:310px;top:40px', 240), ask: bubble('you', 'Turkey Club is $16 now, and we’re out of Grilled Cheese.', 'left:240px;top:200px;width:392px'),
  done: bubble('us', 'Done. It’s live.', 'left:300px;top:240px;width:236px'), reply: '<div class="reply" style="left:240px;top:200px;width:392px"><b>★★★★★</b><span>Reply posted</span><p>Thank you! See you next Sunday.</p></div>',
  'site-pop': web('pop'), 'site-coastal': web('coastal'), 'site-neon': web('neon'),
  'app-home': phone('app-home.png', 'left:310px;top:40px', 240), 'app-menu': phone('app-menu.png', 'left:310px;top:40px', 240), 'app-rewards': phone('app-rewards.png', 'left:310px;top:40px', 240),
  note: '<div class="note" style="left:220px;top:220px;width:430px"><i></i><div><strong>Bella Luna Cafe</strong><p>Pumpkin pancakes are back, all week.</p></div></div>'
};
const CSS = `*{box-sizing:border-box;margin:0}html,body{width:880px;height:600px;overflow:hidden;background:transparent;font-family:Arial,"Liberation Sans",sans-serif}
body>*{position:absolute}.phone{padding:7px;border-radius:32px;background:#0b1218;box-shadow:0 0 0 2px #45545f,0 26px 50px rgba(0,0,0,.45);overflow:hidden}.phone img{display:block;width:100%;height:100%;object-fit:cover;object-position:top;border-radius:25px}
.sheet{box-shadow:0 22px 44px rgba(0,0,0,.42)}.tv{padding:12px;border-radius:14px;background:#0b1218;box-shadow:0 0 0 2px #3a4852,0 28px 56px rgba(0,0,0,.5)}.tv img{display:block;width:100%;border-radius:4px}.leg{width:180px;height:16px;border-radius:0 0 12px 12px;background:#0b1218}
.tentbox{filter:drop-shadow(0 22px 26px rgba(0,0,0,.45))}.tentbox img{display:block;width:100%;clip-path:polygon(3% 0,97% 0,100% 100%,0 100%)}
.tri{display:flex;filter:drop-shadow(0 24px 30px rgba(0,0,0,.42))}.tri i{display:block;height:100%}.tri i:nth-child(2){filter:brightness(.94)}
.bubble{padding:20px 24px;border-radius:24px;font-size:23px;line-height:1.38;box-shadow:0 14px 30px rgba(0,0,0,.32)}.you{background:#fff;color:#14303a;border-bottom-right-radius:6px}.us{background:#00d6e6;color:#003344;font-weight:700;border-bottom-left-radius:6px}
.reply{padding:18px 24px;border-radius:18px;background:#fff;color:#14303a;box-shadow:0 14px 30px rgba(0,0,0,.32)}.reply b{color:#e09a00;font-size:25px;letter-spacing:3px}.reply span{float:right;padding:5px 13px;border-radius:99px;background:#d8f5e4;color:#0b5a34;font-weight:700;font-size:16px}.reply p{margin-top:9px;font-size:21px}
.qr{width:250px;padding:22px;border-radius:16px;background:#fff;color:#14303a;text-align:center;box-shadow:0 22px 44px rgba(0,0,0,.4)}.qr svg{display:block;width:100%;height:auto}.web{width:620px;border-radius:14px;overflow:hidden;background:#16212a;box-shadow:0 26px 50px rgba(0,0,0,.5)}.web b{display:block;height:26px;background:radial-gradient(circle at 18px 13px,#5b6b76 4.5px,#0000 5px),radial-gradient(circle at 34px 13px,#5b6b76 4.5px,#0000 5px),radial-gradient(circle at 50px 13px,#5b6b76 4.5px,#0000 5px),#16212a}.web img{display:block;width:100%;height:390px;object-fit:cover;object-position:top}
.note{display:flex;gap:16px;align-items:center;padding:18px 20px;border-radius:22px;background:rgba(255,255,255,.96);color:#14303a;box-shadow:0 16px 34px rgba(0,0,0,.4)}.note i{flex:none;width:52px;height:52px;border-radius:13px;background:#17635c}.note strong{font-size:19px}.note p{margin-top:3px;font-size:19px}
.qr em{display:block;margin-top:14px;font:700 19px Arial,sans-serif}`;
mkdirSync(join(ROOT, 'assets/layers'), { recursive: true });
for (const [name, html, layer] of [...Object.entries(S), ...Object.entries(L).map((x) => [...x, true])]) {
  writeFileSync(file(`_${name}.html`), `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${html}`);
  const p = await browser.newPage({ viewport: { width: 880, height: 600 } }); await p.goto(`file://${file(`_${name}.html`)}`, { waitUntil: 'load' }); await p.waitForTimeout(200);
  await p.screenshot({ path: file(`${name}_.png`), omitBackground: true }); await p.close();
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;i=Image.open(sys.argv[1]);i=i.crop(i.getbbox()) if "/layers/" in sys.argv[2] else i;i.save(sys.argv[2],quality=84,method=6)', file(`${name}_.png`), layer ? join(ROOT, `assets/layers/${name}.webp`) : join(OUT, `${name}.webp`)]);
}
await browser.close(); console.log('assets/plans and assets/layers updated');
