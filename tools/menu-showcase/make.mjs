// Builds the 15 menu designs as real sample menus (samples/menus/<design>.html) for the same invented cafe as the website
// samples, and the pictures of them that the Menus and Restaurant Menu Templates pages and the MΞNU app show on a computer
// and a phone (assets/menu-designs/<design>-desktop.webp, -phone.webp, -thumb.webp). Owner, Dec 30, 2026: "similar to the
// one on the websites page ... but in this case it will only be menus". Script on the page: showcase.js.
// Re-run after any change to a menu design:
//   cd booking-api && npm ci && cd .. && node --no-warnings tools/menu-showcase/make.mjs [design ...]
// Needs Playwright with Chrome or Chromium, and Python with Pillow. No AI is used, here or when a visitor opens one.
import { mkdirSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildDesignedMenuHtml } from '../../booking-api/src/producers/menu-qr/design.js';
import { MENU_DESIGNS, designStyle } from '../../booking-api/src/producers/menu-qr/menu-designs.js';
import { SAMPLE, SAMPLE_MENU } from '../howto-videos/sample.mjs';
import { chromium } from '../howto-videos/pw.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const FONTS = 'https://menu-made.com/assets/fonts/';
const only = process.argv.slice(2);
// "Original" keeps the look of the owner's own printed menu: here, the cream and green one the how-to video uploads.
const PRINTED = { paper: '#f4ecd8', text: '#2f4a3a', heading: '#2f4a3a', accent: '#2f4a3a', item: '#2f4a3a', price: '#2f4a3a', title_font: 'classic-serif', heading_font: 'classic-serif', body_font: 'classic-serif', heading_case: 'upper', item_case: 'as-printed', heading_align: 'left', divider: 'line', item_layout: 'stacked' };
const BAR = (label) => `<div class="mmbar"><span><b>${label}</b> design, sample menu</span><a href="/online-menu#try-free" target="_top">See yours free</a></div>`;
const BAR_CSS = '<style>.mmbar{position:relative;z-index:99;display:flex;justify-content:center;align-items:center;gap:16px;flex-wrap:wrap;padding:9px 16px;background:#003344;color:#fff;font:400 15px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-transform:none;letter-spacing:0}.mmbar a{padding:6px 14px;border-radius:99px;background:#00d6e6;color:#003344;font-weight:700;text-decoration:none}html.shot .mmbar{display:none}@media print{.mmbar{display:none}}</style>';

const designs = MENU_DESIGNS.filter((d) => !only.length || only.includes(d.key));
mkdirSync(join(ROOT, 'samples/menus'), { recursive: true });
for (const d of designs) {
  const html = buildDesignedMenuHtml({ businessName: SAMPLE.business, menu: SAMPLE_MENU, style: d.key === 'yours' ? PRINTED : designStyle(d.key, SAMPLE_MENU) });
  writeFileSync(join(ROOT, 'samples/menus', `${d.key}.html`), html.replace('</head>', () => `<meta name="robots" content="noindex">\n${BAR_CSS}\n</head>`).replace(/<body([^>]*)>/, (m) => `${m}${BAR(d.label)}`));
}

mkdirSync(join(ROOT, 'assets/menu-designs'), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'menu-showcase-'));
const browser = await chromium.launch(existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {});
try {
  for (const d of designs) {
    for (const [kind, width, height, cut, w] of [['desktop', 1100, 760, 2000, 1000], ['phone', 390, 800, 1500, 390], ['thumb', 1100, 688, 688, 260]]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.route(`${FONTS}*`, (route) => route.fulfill({ path: join(ROOT, 'assets/fonts', route.request().url().split('/').pop()), headers: { 'Access-Control-Allow-Origin': '*' } }));
      await page.goto(`file://${ROOT}samples/menus/${d.key}.html`, { waitUntil: 'load' });
      await page.evaluate(async () => { document.documentElement.classList.add('shot'); await document.fonts.ready; });
      await page.waitForTimeout(500);
      const png = join(tmp, `${d.key}-${kind}.png`);
      await page.screenshot({ path: png, fullPage: true });
      execFileSync('python3', ['-c', 'import sys;from PIL import Image;a,b,c,w=sys.argv[1:];i=Image.open(a).convert("RGB");i=i.crop((0,0,i.width,min(i.height,int(c))));w=int(w);i.resize((w,round(i.height*w/i.width)),Image.LANCZOS).save(b,quality=76,method=6)', png, join(ROOT, `assets/menu-designs/${d.key}-${kind}.webp`), String(cut), String(w)]);
      await page.close();
    }
    console.log(d.key);
  }
} finally { await browser.close(); }
