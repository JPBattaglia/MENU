// Diet and allergen marks the menu already uses, shown as icons with a key on the print PDFs and the TV screen
// (owner, Nov 5, 2026). Only marks written on the menu itself are read, in brackets after an item or in its
// description, such as "Garden Salad (V, GF)" or "[vegan]". Nothing is guessed from ingredients: an allergen mark
// that isn't on the customer's menu never appears.
//   splitMarks(text) -> { text, marks }   text without the bracketed marks, marks as codes in MARKS order
//   markItems(menu)  -> { menu, used }     every item's name and description split; used = codes found, in order

// group "diet" marks describe the dish; group "allergen" marks say what it contains. The nine allergens are the US
// major food allergens, the same nine California's SB 68 asks chains to show (owner, Dec 1, 2026: included in every
// plan). short is the word used in the editor's tick boxes and the guest filter ("No milk").
const MARKS = [
  { code: "V", label: "Vegetarian", short: "Vegetarian", group: "diet", words: ["v", "veg", "vegetarian"] },
  { code: "VG", label: "Vegan", short: "Vegan", group: "diet", words: ["vg", "ve", "vegan"] },
  { code: "GF", label: "Gluten-free", short: "Gluten-free", group: "diet", words: ["gf", "gluten free", "gluten-free"] },
  { code: "DF", label: "Dairy-free", short: "Dairy-free", group: "diet", words: ["df", "dairy free", "dairy-free"] },
  // A menu that only says "nuts" doesn't say which kind, so N stays its own mark and the guest filter treats it as both.
  { code: "N", label: "Contains nuts", short: "Nuts (kind not given)", group: "allergen", words: ["n", "contains nuts", "nuts"] },
  { code: "HOT", label: "Spicy", short: "Spicy", group: "diet", words: ["spicy", "hot", "\u{1f336}", "\u{1f336}\ufe0f"] },
  { code: "MI", label: "Contains milk", short: "Milk", group: "allergen", words: ["milk", "contains milk", "contains dairy"] },
  { code: "EG", label: "Contains eggs", short: "Eggs", group: "allergen", words: ["egg", "eggs", "contains egg", "contains eggs"] },
  { code: "FI", label: "Contains fish", short: "Fish", group: "allergen", words: ["fish", "contains fish"] },
  { code: "SH", label: "Contains shellfish", short: "Shellfish", group: "allergen", words: ["shellfish", "contains shellfish", "crustacean shellfish"] },
  { code: "TN", label: "Contains tree nuts", short: "Tree nuts", group: "allergen", words: ["tree nut", "tree nuts", "contains tree nuts"] },
  { code: "PN", label: "Contains peanuts", short: "Peanuts", group: "allergen", words: ["peanut", "peanuts", "contains peanuts"] },
  { code: "WH", label: "Contains wheat", short: "Wheat", group: "allergen", words: ["wheat", "contains wheat"] },
  { code: "SO", label: "Contains soy", short: "Soy", group: "allergen", words: ["soy", "soya", "soybeans", "contains soy"] },
  { code: "SE", label: "Contains sesame", short: "Sesame", group: "allergen", words: ["sesame", "contains sesame"] }
];
const BY_WORD = new Map(MARKS.flatMap((mark) => mark.words.map((word) => [word, mark.code])));
const ORDER = MARKS.map((mark) => mark.code);

// A bracket group counts only when every part of it is a known mark, so "(6 pieces)" or "(add bacon)" stay as text.
function splitMarks(text) {
  const marks = new Set();
  const out = String(text ?? "").replace(/\s*[([]([^()[\]]{1,40})[)\]]/g, (whole, inner) => {
    const parts = inner.split(/\s*[,/|&+]\s*|\s+and\s+/i).map((part) => part.trim().toLowerCase()).filter(Boolean);
    if (!parts.length || !parts.every((part) => BY_WORD.has(part))) return whole;
    parts.forEach((part) => marks.add(BY_WORD.get(part)));
    return "";
  }).replace(/\s+/g, " ").trim();
  return { text: out, marks: ORDER.filter((code) => marks.has(code)) };
}

function markItems(menu) {
  const used = new Set();
  const sections = (menu?.sections || []).map((section) => ({
    ...section,
    items: (section.items || []).map((item) => {
      const name = splitMarks(item?.name);
      const description = splitMarks(item?.description);
      const tagged = normalizeTags(item?.tags);
      const marks = ORDER.filter((code) => name.marks.includes(code) || description.marks.includes(code) || tagged.includes(code));
      marks.forEach((code) => used.add(code));
      return { ...item, name: name.text || String(item?.name ?? ""), description: description.text, marks };
    })
  }));
  return { menu: { ...menu, sections }, used: ORDER.filter((code) => used.has(code)) };
}

const markLabel = (code) => MARKS.find((mark) => mark.code === code)?.label || code;

// Stage 15 "AI menu details" (Nov 17, 2026): an item can also carry marks as data, item.tags = ["V", "GF"], read with
// the menu (the reader maps the menu's own symbols and key, never guesses from ingredients) or ticked by the owner in
// the menu editor. normalizeTags keeps known codes only, in MARKS order, no repeats.
const CODES = new Set(ORDER);
function normalizeTags(list) {
  const given = new Set((Array.isArray(list) ? list : []).map((code) => String(code ?? "").trim().toUpperCase()).filter((code) => CODES.has(code)));
  return ORDER.filter((code) => given.has(code));
}

// A freshly read item: marks written in brackets move out of its name and description into tags, joined with the
// tags the reader gave. Returns a new item; an item with no marks comes back unchanged apart from an absent tags key.
function tagItem(item) {
  const name = splitMarks(item?.name);
  const description = splitMarks(item?.description);
  const tags = normalizeTags([...(item?.tags || []), ...name.marks, ...description.marks]);
  const out = { ...item, name: name.text || String(item?.name ?? ""), description: description.text };
  delete out.tags;
  return tags.length ? { ...out, tags } : out;
}

const tagMenu = (menu) => ({ ...menu, sections: (menu?.sections || []).map((section) => ({ ...section, items: (section.items || []).map(tagItem) })) });

// Every code, in order, for the AI schemas (the menu reader and Menu Care).
const MARK_CODES = [...ORDER];
// The nine, then N; the order of the guest filter and the allergen chart. (MARKS keeps the older marks first so pages
// made before Dec 1, 2026 read back in the same order.)
const ALLERGENS = ["MI", "EG", "FI", "SH", "TN", "PN", "WH", "SO", "SE", "N"];

// The owner's allergen check (Dec 1, 2026): the Pacific date they confirmed every item's allergen marks, or "".
// Only a checked menu shows guests the allergy filter and the allergen chart.
const checkedDate = (value) => (/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(value ?? "")) ? String(value) : "");
const pacificToday = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const showDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };

// The allergy filter bar and allergen chart (design.js). Like the language bar (translate.js), every colour is the menu's
// own: the page colour behind, the highlight colour for borders and ticked chips, the main colour for the words. Text on
// a ticked chip is the page colour, since a dark design's highlight is light. long-prices.js adds the same rules to
// pages saved before Dec 16, 2026, so each rule here also undoes the old white, rounded box.
const FILTER_CSS = `.mmf { margin: 0; padding: 6px 12px; border: 0; border-radius: 0; background: var(--paper); text-align: center; }
  .mmf summary { display: inline-block; padding: 4px 12px; border: 1px solid var(--accent); border-radius: 999px; background: var(--paper); color: var(--primary); font: 600 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0; text-transform: none; cursor: pointer; user-select: none; list-style: none; }
  .mmf summary::-webkit-details-marker { display: none; }
  .mmf summary::after { content: " \\25BE"; }
  .mmf details[open] summary::after { content: " \\25B4"; }
  .mmf details[open] summary { margin-bottom: 8px; }
  .mmf:has(.mmf-box:checked) summary { background: var(--accent); border-color: var(--accent); color: var(--paper); }
  .mmf summary:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .mmf-row { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 5px; margin: 0 0 6px; }
  .mmf-head { flex-basis: 100%; color: var(--primary); font: 700 11px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: .5px; text-transform: uppercase; }
  .mmf-box { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .mmf-chip { padding: 3px 9px; border: 1px solid var(--accent); border-radius: 999px; background: var(--paper); color: var(--primary); font: 600 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; user-select: none; }
  .mmf-box:checked + .mmf-chip { background: var(--accent); border-color: var(--accent); color: var(--paper); }
  .mmf-box:focus-visible + .mmf-chip { outline: 2px solid var(--primary); outline-offset: 2px; }
  .allergen-check { max-width: 720px; margin: 2px auto 2px; color: var(--muted); font: 11px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }`;
// The filter's inside, folded behind one small button (owner, Dec 16, 2026: "make the Hide dishes section smaller,
// it's distracting from the menu"). A <details>, since hosted menus run no scripts. The button fills with the highlight
// colour while any box is ticked, so a guest can see dishes are being hidden even with it folded.
const FILTER_BUTTON = "Allergies and diets";
const foldFilter = (inner) => `<details><summary><span class="key-label">${FILTER_BUTTON}</span></summary>${inner}</details>`;
const CHART_CSS = `.allergen-chart { margin-top: 24px; }
  .allergen-chart summary { cursor: pointer; color: var(--primary); font-weight: 700; }
  .chart-wrap { overflow-x: auto; margin-top: 10px; }
  .allergen-chart table { border-collapse: collapse; width: 100%; font-size: 13px; background: var(--paper); color: var(--ink); }
  .allergen-chart th, .allergen-chart td { padding: 5px 6px; border: 1px solid var(--rule); text-align: center; }
  .allergen-chart tbody th { text-align: left; font-weight: 600; }
  .allergen-chart .chart-sec th { background: color-mix(in srgb, var(--paper) 92%, var(--ink)); color: var(--primary); text-transform: uppercase; letter-spacing: .5px; font-size: 12px; }
  .allergen-chart td { color: var(--primary); }`;

export { FILTER_CSS, CHART_CSS, FILTER_BUTTON, foldFilter, MARKS, MARK_CODES, ALLERGENS, splitMarks, markItems, markLabel, normalizeTags, tagItem, tagMenu, checkedDate, pacificToday, showDate };
