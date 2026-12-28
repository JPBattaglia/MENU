// Builds the 12 website designs as real, clickable sample sites (samples/<design>/) for one invented cafe, and the
// pictures of them the Websites and home pages use (assets/designs/<design>-desktop.webp, -phone.webp). Owner,
// Dec 28, 2026: "The entire menu site needs to be a representation of menu's website development capabilities".
// Re-run after any change to a website design:
//   cd booking-api && npm ci && cd .. && node --no-warnings tools/site-showcase/make.mjs [design ...]
// Needs Google Chrome (or Playwright's Chromium), Python with Pillow, and Google Fonts reachable for the pictures.
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DESIGNS, buildDesignSite } from '../../booking-api/src/producers/website/templates/index.js';
import { SAMPLE, SAMPLE_MENU } from '../howto-videos/sample.mjs';
import { chromium } from '../howto-videos/pw.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const only = process.argv.slice(2);
const PHOTOS = [['breakfast-1', 'Breakfast bowls, toast and fruit on a white table'], ['coffee-1', 'A cappuccino with a heart in the foam'], ['breakfast-2', 'Pancakes topped with banana'], ['restaurant-4', 'Tables by the window'], ['coffee-2', 'Espresso pouring from the machine']];
const offerings = SAMPLE_MENU.sections.map((s) => `# ${s.name}\n${s.items.map((i) => `${i.name} | ${i.description} | $${i.price}`).join('\n')}`).join('\n');
// Designs that lay the words over the photo lead with the darker one, so they read well.
const OVER_PHOTO = new Set(['trattoria', 'night', 'fine', 'coastal', 'taproom', 'lounge', 'neon']);
const photosFor = (key) => (OVER_PHOTO.has(key) ? [PHOTOS[1], PHOTOS[0], ...PHOTOS.slice(2)] : PHOTOS);
const site = (key) => ({
  name: SAMPLE.business, kind: 'restaurant', about: '', offerings, phone: '(415) 555-0142', address: '48 Sample Street, San Francisco, CA', email: '',
  hours: 'Mon-Fri: 7am-4pm\nSat-Sun: 8am-3pm', style: 'modern', brand: '', instagram: '', facebook: '', events: false, drink_note: false, logo: null,
  headings: { menu: 'Our menu', about: 'Our story', visit: 'Come by' },
  photos: photosFor(key).map(([file, alt]) => ({ path: `/assets/mood/${file}.jpg`, alt }))
});
const copy = {
  tagline: 'Breakfast, lunch and good coffee, all day', intro: 'Pancakes off the griddle, sandwiches on fresh sourdough and coffee made the way you like it.',
  about: ['Bella Luna started with one griddle, one espresso machine and a long line on Sunday mornings.', 'We still cook everything to order, from the first pancake to the last grilled cheese. Pull up a chair and stay a while.'],
  meta_description: 'A sample website by MENU-MADE.', meta_about: 'About Bella Luna Cafe, a sample website by MENU-MADE.'
};
// A slim bar on every sample page: it is a sample, and where to get one.
const BAR = (label) => `<div class="mmbar"><span><b>${label}</b> design, sample site</span><a href="/website-design#try-free" target="_top">See yours free</a></div>`;
const BAR_CSS = '.mmbar{position:relative;z-index:99;display:flex;justify-content:center;align-items:center;gap:16px;flex-wrap:wrap;padding:9px 16px;background:#003344;color:#fff;font:400 15px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}.mmbar a{padding:6px 14px;border-radius:99px;background:#00d6e6;color:#003344;font-weight:700;text-decoration:none}html.shot .mmbar{display:none}\n';

const designs = DESIGNS.filter((d) => !only.length || only.includes(d.key));
for (const d of designs) {
  const dir = join(ROOT, 'samples', d.key);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(buildDesignSite(site(d.key), copy, d.key))) {
    let out = text;
    if (name.endsWith('.html')) out = text.replace('</head>', '<meta name="robots" content="noindex">\n</head>').replace(/<body([^>]*)>/, (m) => `${m}${BAR(d.label)}`);
    if (name === 'styles.css') out = text + BAR_CSS;
    writeFileSync(join(dir, name), out);
  }
}

// ---- pictures ---------------------------------------------------------------------------------------------------
mkdirSync(join(ROOT, 'assets/designs'), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'showcase-'));
const port = 8137;
const { spawn } = await import('node:child_process');
const server = spawn('python3', ['-m', 'http.server', String(port), '-d', ROOT], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));
const browser = await chromium.launch();
try {
  for (const d of designs) {
    for (const [kind, width, height, cut, w, file] of [['desktop', 1280, 800, 2400, 1000, 'index'], ['phone', 390, 800, 1500, 390, 'menu'], ['thumb', 1280, 800, 800, 260, 'index'], ...(d.key === 'trattoria' ? [['page-home', 1280, 960, 960, 560, 'index'], ['page-menu', 1280, 960, 960, 560, 'menu'], ['page-about', 1280, 960, 960, 560, 'about'], ['page-contact', 1280, 960, 960, 560, 'contact']] : [])]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.goto(`http://localhost:${port}/samples/${d.key}/${file}.html`, { waitUntil: 'load' });
      await page.evaluate(async () => { document.documentElement.classList.add('shot'); await document.fonts.ready; });
      await page.waitForTimeout(500);
      const png = join(tmp, `${d.key}-${kind}.png`);
      await page.screenshot({ path: png, fullPage: true });
      execFileSync('python3', ['-c', 'import sys;from PIL import Image;a,b,c,w=sys.argv[1:];i=Image.open(a).convert("RGB");i=i.crop((0,0,i.width,min(i.height,int(c))));w=int(w);i.resize((w,round(i.height*w/i.width)),Image.LANCZOS).save(b,quality=74,method=6)', png, join(ROOT, `assets/designs/${d.key}-${kind}.webp`), String(cut), String(w)]);
      await page.close();
    }
    console.log(d.key);
  }
} finally { await browser.close(); server.kill(); }
