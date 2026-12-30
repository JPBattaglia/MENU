// Draws the three pictures in "Three steps" on the home page and in the MΞNU app (assets/steps/*.webp): the sample
// paper menu, the same menu in three real designs, and the chosen one live with its QR code (which opens
// menu-made.com/sample-menu). Re-run after a menu design used here changes:
//   cd booking-api && npm ci && cd .. && node --no-warnings tools/home-steps/make.mjs      (needs Google Chrome and Python Pillow)
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const ROOT = new URL('../../', import.meta.url).pathname;
const QRCode = createRequire(join(ROOT, 'booking-api/package.json'))('qrcode');
const { buildDesignedMenuHtml } = await import('../../booking-api/src/producers/menu-qr/design.js');
const { designStyle } = await import('../../booking-api/src/producers/menu-qr/menu-designs.js');
const { SAMPLE, SAMPLE_MENU } = await import('../howto-videos/sample.mjs');
const W = 880, H = 600;
// Step 3 shows the Taproom design's menu page (owner, Dec 30, 2026). It comes from samples/taproom without the sample bar;
// its greens are lighter here than in the design itself (owner, same day: "looks too dark"),
// and the slim photo keeps Turkey Club where the scroll in main.css (mm-an-scroll) stops.
const { createServer } = await import('node:http');
const { readFileSync, existsSync } = await import('node:fs');
const taproom = (price) => readFileSync(join(ROOT, 'samples/taproom/menu.html'), 'utf8').replace(/<div class="mmbar">.*?<\/div>/s, '')
  .replace('</head>', '<style>.page-band{height:92px!important;min-height:0!important;overflow:hidden}body{background:#2f5a49!important}.board{background:#3d7360!important;border-color:#e6c24a99!important}.board h3{background:#f0c93f!important}.board .item-price,.sub{color:#ffdc62!important}.board .item-desc{color:#eef0e2!important;opacity:1!important}header.top{background:#28503f!important}.page-band img{width:100%;height:92px!important;object-fit:cover}</style></head>')
  .replace(/(Turkey Club<\/span><span class="item-price">)\$\d+/, (m, before) => `${before}$${price}`);
const files = createServer((q, a) => {
  const path = decodeURIComponent(q.url.split('?')[0]), price = /^\/samples\/taproom\/step-(\d+)$/.exec(path)?.[1];
  if (price) return a.setHeader('Content-Type', 'text/html; charset=utf-8').end(taproom(price));
  const file = join(ROOT, path); if (!existsSync(file) || path.endsWith('/')) return a.writeHead(404).end();
  a.setHeader('Content-Type', path.endsWith('.css') ? 'text/css' : path.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream').end(readFileSync(file));
});
await new Promise((ok) => files.listen(0, '127.0.0.1', ok));
const HERE = `http://127.0.0.1:${files.address().port}`;
const dir = mkdtempSync(join(tmpdir(), 'steps-'));
const design = (key) => { writeFileSync(join(dir, `${key}.html`), buildDesignedMenuHtml({ businessName: SAMPLE.business, menu: SAMPLE_MENU, style: designStyle(key, SAMPLE_MENU) })); return `${key}.html`; };
const phone = (key, css, w = 230) => `<div class="phone" style="width:${w}px;height:${w * 2.02}px;${css}"><div class="scr"><iframe scrolling="no" src="${design(key)}" style="transform:scale(${(w - 14) / 400})"></iframe></div></div>`;
const paper = SAMPLE_MENU.sections.slice(0, 3).map((s) => `<h3>${s.name}</h3>${s.items.map((i) => `<p><span>${i.name}</span><i></i><b>${i.price}</b></p>`).join('')}`).join('');
const qr = await QRCode.toString('https://menu-made.com/sample-menu', { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#10182b', light: '#0000' } });
const scenes = {
  upload: `<div class="paper"><h2>${SAMPLE.business}</h2><small>MENU</small>${paper}</div><div class="frame"><u></u><u></u><u></u><u></u></div><div class="scan"></div>`,
  design: `${phone('diner', 'left:120px;top:92px;transform:rotate(-9deg)', 212)}${phone('garden', 'right:120px;top:92px;transform:rotate(9deg)', 212)}${phone('night', 'left:316px;top:42px;box-shadow:0 0 0 5px #00d6e6,0 0 60px rgba(0,214,230,.55),0 26px 50px rgba(0,0,0,.5)', 248)}<div class="tick"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>`,
  live: `${phone('night', 'left:150px;top:42px;transform:rotate(-4deg)', 248)}<div class="live"><span></span>Live</div><div class="tent"><strong>${SAMPLE.business}</strong><div class="qr">${qr}</div><em>Scan for our menu</em></div><div class="foot"></div>`
};
const CSS = `*{box-sizing:border-box;margin:0}html,body{width:${W}px;height:${H}px;overflow:hidden;background:transparent;font-family:Arial,Helvetica,sans-serif}
.phone{position:absolute;padding:7px;border-radius:34px;background:#0b1218;box-shadow:0 0 0 2px #3b4a55,0 26px 50px rgba(0,0,0,.45)}.scr{width:100%;height:100%;border-radius:27px;overflow:hidden;background:#fff}
iframe{width:400px;height:880px;border:0;transform-origin:0 0;display:block}
.paper{position:absolute;left:256px;top:44px;width:368px;height:512px;padding:30px 34px;background:linear-gradient(160deg,#fffdf6,#efe6d2);color:#3a332a;transform:rotate(-4deg);box-shadow:0 26px 50px rgba(0,0,0,.45);font-family:Georgia,"Liberation Serif",serif}
.paper h2{text-align:center;font-size:31px;font-weight:700}.paper small{display:block;text-align:center;letter-spacing:.4em;font-size:12px;margin:5px 0 8px}.paper h3{font-size:18px;margin:15px 0 6px;border-bottom:1px solid #b9ab90;padding-bottom:3px}
.paper p{display:flex;gap:7px;align-items:baseline;font-size:15.5px;line-height:1.62}.paper p i{flex:1;border-bottom:1.5px dotted #a89a80}
.frame u{position:absolute;width:52px;height:52px;border:6px solid #00d6e6}.frame u:nth-child(1){left:196px;top:20px;border-right:0;border-bottom:0;border-top-left-radius:16px}.frame u:nth-child(2){right:196px;top:20px;border-left:0;border-bottom:0;border-top-right-radius:16px}.frame u:nth-child(3){left:196px;bottom:20px;border-right:0;border-top:0;border-bottom-left-radius:16px}.frame u:nth-child(4){right:196px;bottom:20px;border-left:0;border-top:0;border-bottom-right-radius:16px}
.scan{position:absolute;left:206px;right:206px;top:296px;height:4px;border-radius:4px;background:#00d6e6;box-shadow:0 0 22px 5px rgba(0,214,230,.75)}
.tick{position:absolute;left:522px;top:20px;width:66px;height:66px;border-radius:50%;background:#00d6e6;box-shadow:0 8px 20px rgba(0,0,0,.4)}.tick svg{width:100%;height:100%;padding:12px;fill:none;stroke:#003344;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}
.live{position:absolute;left:344px;top:26px;display:flex;align-items:center;gap:10px;padding:11px 20px;border-radius:99px;background:#fff;color:#0b3b2a;font-weight:700;font-size:25px;box-shadow:0 8px 20px rgba(0,0,0,.4)}.live span{width:15px;height:15px;border-radius:50%;background:#17b26a}
.tent{position:absolute;left:478px;top:150px;width:256px;height:366px;padding:26px 24px;border-radius:14px;text-align:center;background:linear-gradient(#ffb300,#ff9f1a);color:#10182b;box-shadow:0 26px 40px rgba(0,0,0,.4)}.tent strong{display:block;font-size:27px;line-height:1.1}.qr{margin:18px auto 14px;width:184px;padding:14px;background:#fff;border-radius:12px}.qr svg{display:block;width:100%}.tent em{font-style:normal;font-weight:700;font-size:18px}
.foot{position:absolute;left:462px;top:516px;width:288px;height:14px;border-radius:8px;background:#10182b}`;
mkdirSync(join(ROOT, 'assets/steps'), { recursive: true });
for (const [name, html] of Object.entries(scenes)) {
  const file = join(dir, `_${name}.html`), png = join(dir, `${name}.png`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${html}`);
  execFileSync('google-chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000', `--window-size=${W},${H}`, '--virtual-time-budget=8000', `--screenshot=${png}`, `file://${file}`], { stdio: 'ignore' });
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).crop((0,0,880,600)).save(sys.argv[2],quality=86,method=6)', png, join(ROOT, `assets/steps/${name}.webp`)]);
}

// The moving version (owner, Dec 28, 2026: "make the 3 steps images in the home page more animated"): the same things as
// separate pieces, which main.css (.mm-anim) and app.css move. The flat pictures above stay for older copies of the app.
const { chromium } = await import('../howto-videos/pw.mjs');
const PARTS = join(ROOT, 'assets/steps/parts'); mkdirSync(PARTS, { recursive: true });
const browser = await chromium.launch();
async function part(name, html, clip, scale = 2, url = '') {
  const p = await browser.newPage({ viewport: { width: Math.max(400, clip.width), height: clip.height }, deviceScaleFactor: scale });
  await (url ? p.goto(url, { waitUntil: 'load' }) : p.setContent(html, { waitUntil: 'load' })); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600);
  const png = join(dir, `part-${name}.png`); await p.screenshot({ path: png, clip: { x: 0, y: 0, ...clip }, omitBackground: true }); await p.close();
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).save(sys.argv[2],quality=82,method=6)', png, join(PARTS, `${name}.webp`)]);
}
const screen = (key, menu = SAMPLE_MENU) => buildDesignedMenuHtml({ businessName: SAMPLE.business, menu, style: designStyle(key, menu) });
const loose = (html) => `<!doctype html><meta charset="utf-8"><style>${CSS} html,body{width:auto;height:auto}.paper,.tent,.foot{left:0;top:0;transform:none;box-shadow:none}.tent{left:16px}.foot{top:366px}</style>${html}`;
await part('paper', loose(scenes.upload.split('<div class="frame">')[0]), { width: 368, height: 512 });
await part('tent', loose(scenes.live.slice(scenes.live.indexOf('<div class="tent">'))), { width: 288, height: 380 });
for (const key of ['diner', 'garden']) await part(key, screen(key), { width: 400, height: 840 }, 1.3);
await part('night', screen('night'), { width: 400, height: 1300 }, 1.3);
await part('taproom', '', { width: 400, height: 1300 }, 1.3, `${HERE}/samples/taproom/step-15`); await part('taproom-changed', '', { width: 400, height: 1300 }, 1.3, `${HERE}/samples/taproom/step-16`);
await browser.close(); files.close();
console.log('assets/steps updated');
