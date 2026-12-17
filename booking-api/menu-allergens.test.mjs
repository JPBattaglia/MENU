// The nine major allergens, the owner's allergen check, the guests' allergy filter and the allergen chart
// (owner, Dec 1, 2026: included in every plan). Run: node --no-warnings --test booking-api/menu-allergens.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { splitMarks, tagMenu, normalizeTags, checkedDate, pacificToday, showDate, ALLERGENS } = await import('./src/producers/menu-qr/dietary.js');
const { buildDesignedMenuHtml, assertMenuRendered } = await import('./src/producers/menu-qr/design.js');
const { parseMenuHtml, cleanMenu, diffMenus, describeDiff, checkChange } = await import('./src/producers/menu-care/menu-edit.js');
const { pageStrings, translateMenuHtml } = await import('./src/producers/menu-qr/translate.js');
const { stackSizePrices } = await import('./src/producers/menu-qr/long-prices.js');

const MENU = {
  sections: [
    { name: 'Starters', items: [
      { name: 'Satay', description: 'Chicken, peanut sauce', price: '$12', tags: ['PN', 'SO'] },
      { name: 'Garden Salad', description: 'Greens', price: '$10', tags: ['VG', 'GF'] },
      { name: 'Walnut Tart', description: 'Pastry', price: '$9', tags: ['N', 'MI', 'EG', 'WH'] }
    ] },
    { name: 'Mains', items: [
      { name: 'Shrimp Pasta', description: 'Garlic butter', price: '$24', tags: ['SH', 'MI', 'WH'] },
      { name: 'Grilled Fish', description: 'Lemon', price: '$26', tags: ['FI', 'GF'] }
    ] }
  ],
  notes: ''
};
const page = (menu) => buildDesignedMenuHtml({ businessName: 'Leaf Cafe', menu });

test('the nine allergens are known marks, read only from what the menu writes', () => {
  assert.deepEqual(ALLERGENS, ['MI', 'EG', 'FI', 'SH', 'TN', 'PN', 'WH', 'SO', 'SE', 'N']);
  assert.deepEqual(normalizeTags(['se', 'mi', 'V', 'xx']), ['V', 'MI', 'SE']);
  assert.deepEqual(splitMarks('Pudding (contains milk, eggs)'), { text: 'Pudding', marks: ['MI', 'EG'] });
  assert.deepEqual(splitMarks('Noodles (peanuts / sesame)'), { text: 'Noodles', marks: ['PN', 'SE'] });
  assert.deepEqual(splitMarks('Pad Thai, peanuts, shrimp'), { text: 'Pad Thai, peanuts, shrimp', marks: [] }, 'nothing guessed from ingredients');
  assert.deepEqual(splitMarks('Omelette (3 eggs)'), { text: 'Omelette (3 eggs)', marks: [] });
  assert.deepEqual(tagMenu({ sections: [{ name: 'A', items: [{ name: 'Tofu (soy)', description: '', price: '' }] }] }).sections[0].items[0].tags, ['SO']);
});

test('without the owner check there is no filter and no chart, only the marks', () => {
  const html = page(MENU);
  assert.match(html, /data-tags="PN SO"/);
  assert.doesNotMatch(html, /class="mmf"|allergen-chart|allergen-check/);
  assert.deepEqual(parseMenuHtml(html).menu.allergens_checked, undefined);
});

test('a checked menu shows the filter, the dated check line and the chart, with no script', () => {
  const html = page({ ...MENU, allergens_checked: '2026-12-01' });
  assert.doesNotMatch(html, /<script\b|\bon\w+\s*=/i, 'hosted menus are served without scripts');
  for (const code of ['MI', 'EG', 'FI', 'SH', 'TN', 'PN', 'WH', 'SO', 'SE', 'N']) assert.match(html, new RegExp(`id="mmf-${code}"`));
  for (const code of ['V', 'VG', 'GF']) assert.match(html, new RegExp(`id="mmf-${code}"`), `diet filter ${code}`);
  assert.match(html, /id="mmf-DF"/, 'vegan items count as dairy-free');
  assert.match(html, /Allergen information from Leaf Cafe, checked Dec 1, 2026\./);
  // No peanuts hides PN items and N (nuts of no stated kind); vegan shows only VG items.
  assert.match(html, /body:has\(#mmf-PN:checked\) \.menu-section li:has\(\.tags\[data-tags~="PN"\], \.tags\[data-tags~="N"\]\) \{ display: none; \}/);
  assert.match(html, /body:has\(#mmf-VG:checked\) \.menu-section li:not\(:has\(\.tags\[data-tags~="VG"\]\)\) \{ display: none; \}/);
  assert.match(html, /body:has\(#mmf-V:checked\) \.menu-section li:not\(:has\(\.tags\[data-tags~="V"\], \.tags\[data-tags~="VG"\]\)\)/);
  // The chart: a row per item, a dot where it contains the allergen.
  const chart = /<details class="allergen-chart">[\s\S]*<\/details>/.exec(html)[0];
  assert.equal((chart.match(/<span class="chart-item">/g) || []).length, 5);
  assert.match(chart, /<span class="chart-item">Satay<\/span><\/th>(<td[^>]*>[^<]*<\/td>){10}/);
  assert.equal((chart.match(/&#9679;/g) || []).length, 10);
  assertMenuRendered(html, { ...MENU, allergens_checked: '2026-12-01' });
});

test('the check reads back from the page, and the chart adds no items', () => {
  const html = page({ ...MENU, allergens_checked: '2026-12-01' });
  const read = parseMenuHtml(html);
  assert.equal(read.menu.allergens_checked, '2026-12-01');
  assert.deepEqual(read.menu.sections.map((s) => s.items.map((i) => i.name)), MENU.sections.map((s) => s.items.map((i) => i.name)));
  assert.deepEqual(read.menu.sections[0].items[2].tags, ['N', 'MI', 'EG', 'WH']);
  // A design change re-renders from what was read back and keeps the check.
  assert.match(page(read.menu), /data-checked="2026-12-01"/);
});

test('the editor box: ticked dates today, turning it on or off is a change, re-confirming alone is not', () => {
  const today = pacificToday();
  assert.match(today, /^20\d\d-\d\d-\d\d$/);
  assert.equal(cleanMenu({ ...MENU, allergens_checked: true }).menu.allergens_checked, today);
  assert.equal(cleanMenu({ ...MENU, allergens_checked: 'yes' }).menu.allergens_checked, undefined);
  assert.equal(cleanMenu(MENU).menu.allergens_checked, undefined);
  const before = { ...MENU, allergens_checked: '2026-11-20' };
  assert.deepEqual(diffMenus(before, cleanMenu({ ...MENU, allergens_checked: true }).menu), [], 'already checked: no change');
  const off = describeDiff(diffMenus(before, cleanMenu(MENU).menu));
  assert.deepEqual(off, ['Allergen check turned off: the allergy filter and chart are hidden']);
  const on = describeDiff(diffMenus(MENU, cleanMenu({ ...MENU, allergens_checked: true }).menu));
  assert.deepEqual(on, ['Allergen marks confirmed: the allergy filter and chart are on']);
});

test('Menu Care may change allergen marks only when the request talks about them', () => {
  const before = MENU;
  const after = JSON.parse(JSON.stringify(MENU));
  after.sections[1].items[1].tags = ['FI', 'GF', 'SO'];
  const diff = diffMenus(before, after);
  assert.equal(checkChange({ before, after, requestText: 'Raise the fish to $27', diff }).some((p) => /marks on Grilled Fish/.test(p)), true);
  assert.equal(checkChange({ before, after, requestText: 'The grilled fish now has a soy glaze, mark it contains soy', diff }).some((p) => /marks/.test(p)), false);
});

test('dates are checked and shown plainly', () => {
  assert.equal(checkedDate('2026-12-01'), '2026-12-01');
  assert.equal(checkedDate('2026-13-01'), '');
  assert.equal(checkedDate('"><script>'), '');
  assert.equal(showDate('2027-01-09'), 'Jan 9, 2027');
});

test('translated menus translate the filter and check line, and the chart follows the items', () => {
  const html = page({ ...MENU, allergens_checked: '2026-12-01' });
  const strings = pageStrings(html);
  for (const text of ['Hide dishes with', 'Show only', 'Milk', 'Peanuts', 'Allergen chart', 'Allergen information from Leaf Cafe, checked Dec 1, 2026. Kitchens can\'t rule out cross-contact, so tell your server about any allergy.']) {
    assert.ok(strings.includes(text), `translatable: ${text}`);
  }
  assert.equal(strings.filter((s) => s === 'Satay').length, 1, 'chart names are not sent twice');
  const row = { strings: { es: { Satay: 'Satay de pollo', 'Hide dishes with': 'Ocultar platos con', Peanuts: 'Cacahuetes' } } };
  const es = translateMenuHtml(html, { lang: 'es', row, hostedUrl: 'https://menu-made.com/m/leaf' });
  assert.match(es, /<span class="chart-item">Satay de pollo<\/span>/);
  assert.match(es, /<span class="key-label">Ocultar platos con<\/span>/);
  assert.match(es, /<span class="key-label">Cacahuetes<\/span>/);
});

// Owner, Dec 16, 2026: the filter belongs at the very top, under the language selection, in the menu's own colours.
test('the filter is above the header, under the language bar, in the colours of the design', () => {
  const html = page({ ...MENU, allergens_checked: '2026-12-01' });
  assert.match(html, /<body>\s*<div class="mmf"[\s\S]*?<\/div>\s*<header>/);
  assert.equal(html.split('class="mmf"').length, 2, 'once');
  const es = translateMenuHtml(html, { lang: 'es', chosen: ['es'], row: { strings: { es: {} } }, hostedUrl: 'https://menu-made.com/m/leaf' });
  assert.match(es, /<body>\s*<nav class="mm-langs"[\s\S]*?<\/nav>\s*<div class="mmf"/);
  assert.doesNotMatch(html, /\.(mmf|mmf-chip|allergen-chart table) \{[^}]*#fff/, 'no fixed white box on a dark design');
  assert.match(html, /\.mmf-chip \{[^}]*border: 1px solid var\(--accent\)[^}]*background: var\(--paper\); color: var\(--primary\)/);
});

test('a page saved with the open filter (inside the menu, or at the top) gets it moved up and folded when served', () => {
  const now = page({ ...MENU, allergens_checked: '2026-12-01' });
  const box = /<div class="mmf"[\s\S]*?<\/div>/.exec(now)[0];
  // As pages were saved before Dec 16, 2026 (open, inside the menu) and earlier on Dec 16 (open, at the top).
  const open = box.replace(/<details><summary>[\s\S]*?<\/summary>/, '').replace('</details>', '');
  assert.doesNotMatch(open, /<details|<summary/);
  const inside = now.replace(box, '').replace(/<main>\s*/, () => `<main>\n    ${open}\n    `);
  const atTop = now.replace(box, open);
  for (const [name, old] of [['inside the menu', inside], ['at the top', atTop]]) {
    const served = stackSizePrices(old);
    assert.match(served, /<body>\s*<div class="mmf"[^>]*><details><summary><span class="key-label">Allergies and diets<\/span><\/summary>[\s\S]*?<\/details><\/div>\s*<header>/, name);
    assert.equal(served.split('class="mmf"').length, 2, `${name}: moved, not copied`);
    assert.equal(served.split('<style id="mm-filter-top">').length, 2, `${name}: the current styles, once`);
    assert.match(served, /<style id="mm-filter-top">\.mmf \{/);
    assert.equal(stackSizePrices(served), served, `${name}: running twice changes nothing`);
    assert.deepEqual(parseMenuHtml(served).menu, parseMenuHtml(now).menu, name);
  }
  assert.equal(stackSizePrices(now), now, 'a new page is left alone');
});

// Owner, Dec 16, 2026: "can we make the Hide dishes section smaller, it's distracting from the menu".
test('the filter is folded behind one small button, with no script, and still hides dishes while folded', () => {
  const html = page({ ...MENU, allergens_checked: '2026-12-01' });
  const box = /<div class="mmf"[\s\S]*?<\/div>/.exec(html)[0];
  assert.match(box, /^<div class="mmf"[^>]*><details><summary><span class="key-label">Allergies and diets<\/span><\/summary>/);
  assert.doesNotMatch(box, /<details open/, 'folded until a guest opens it');
  for (const inside of ['id="mmf-PN"', 'Hide dishes with', 'Show only', 'class="allergen-check"']) assert.ok(box.includes(inside), inside);
  assert.doesNotMatch(html, /<script\b/i);
  // The hiding rules hang on the page, not on the fold; the button fills while any box is ticked.
  assert.match(html, /body:has\(#mmf-PN:checked\) \.menu-section li:has/);
  assert.match(html, /\.mmf:has\(\.mmf-box:checked\) summary \{ background: var\(--accent\)/);
  assert.ok(pageStrings(html).includes('Allergies and diets'), 'the button is translated with the menu');
});
