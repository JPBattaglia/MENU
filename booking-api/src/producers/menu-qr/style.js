// The look of the customer's own menu, carried onto the phone menu (owner, Nov 5, 2026: generated menus looked
// "remedial" next to the printed ones). The menu reader reports a few design facts (paper color, text colors,
// kind of typeface, capitals, alignment, dividers); this turns them into a safe theme over the standard page.
//   normalizeStyle(raw)      -> style | null   only known values, colors forced to readable contrast
//   styleCss(style)          -> CSS text appended after the standard page styles
//   styleMeta(style) / readStyleMeta(html)   keep the theme in the page so Menu Care updates keep it too
// Fonts are system font stacks (no downloads: the hosted menu's security policy blocks outside stylesheets), chosen
// so iPhones and Macs show a close match and other devices a sensible fallback.

const FONTS = {
  "classic-serif": '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif',
  "elegant-serif": 'Didot, "Bodoni 72", "Bodoni MT", "Hoefler Text", Georgia, serif',
  "modern-sans": '"Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Arial, sans-serif',
  "condensed-sans": '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", sans-serif',
  "rounded-sans": '"SF Pro Rounded", "Arial Rounded MT Bold", "Varela Round", "Avenir Next", sans-serif',
  slab: 'Rockwell, "Roboto Slab", "American Typewriter", Georgia, serif',
  typewriter: '"American Typewriter", "Courier New", Courier, monospace',
  script: '"Snell Roundhand", "Apple Chancery", "Segoe Script", "Brush Script MT", cursive',
  // Hand-lettered chalk (owner, Nov 7, 2026): Chalkboard SE is on every iPhone and Mac; then Mac-only Chalkduster,
  // Marker Felt, and Comic Sans / Comic Neue elsewhere.
  chalk: '"Chalkboard SE", Chalkduster, "Marker Felt", "Comic Sans MS", "Comic Neue", "Segoe Print", cursive'
};
const CASES = { upper: "uppercase", title: "capitalize", "as-printed": "none" };
const DIVIDERS = ["line", "double", "dotted", "ornament", "star", "none"];
const LAYOUTS = ["stacked", "inline", "cards", "grid", "centered", "board", "badge", "columns", "slip"];
// Structure (menu generator designs, Nov 7, 2026: "all the menus look too similar"). CSS only, over the same page, so
// every design keeps the markup Menu Care edits. The reader never sets these: a customer's own menu keeps the defaults.
const HEADERS = ["plain", "band", "arch", "hero", "frame", "split", "ticket", "minimal", "noren", "awning", "masthead", "leaves"];
const NAVS = ["pills", "tabs", "links", "chips", "bar"];
const SECTIONS = ["rule", "banner", "label", "fill", "side", "numbered", "short", "seal", "bracket", "kicker"];
const TEXTURES = ["none", "dots", "lines", "chalk", "grid", "snow", "stars", "bubbles", "confetti", "snowflakes"];
// Holiday decorations (Holiday Menu, owner, Nov 10, 2026): drawn in CSS and inline SVG data (the hosted menu's security
// policy allows data: images, nothing from outside), in fixed holiday colors.
const DECOS = ["none", "holly", "candycane", "baubles", "fireworks", "garland", "lights"];

const hex = (value) => {
  const v = String(value || "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return "#" + v.slice(1).split("").map((c) => c + c).join("");
  return null;
};
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
function luminance(h) {
  const [r, g, b] = channels(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// Moves a color toward black (on light paper) or white (on dark paper) until it reaches the contrast asked for.
function readable(color, paper, min) {
  let c = color;
  const target = luminance(paper) > 0.4 ? [0, 0, 0] : [255, 255, 255];
  for (let i = 0; i < 24 && contrast(c, paper) < min; i++) {
    c = toHex(channels(c).map((v, k) => v + (target[k] - v) * 0.12));
  }
  return c;
}
const mix = (a, b, t) => toHex(channels(a).map((v, k) => v + (channels(b)[k] - v) * t));

function normalizeStyle(raw) {
  if (!raw || typeof raw !== "object") return null;
  const paper = hex(raw.paper) || "#fbf8f3";
  const dark = luminance(paper) < 0.25;
  const text = readable(hex(raw.text) || (dark ? "#f4efe6" : "#1d1d1b"), paper, 7);
  const heading = readable(hex(raw.heading) || text, paper, 4.5);
  const item = readable(hex(raw.item) || text, paper, 4.5);
  const price = readable(hex(raw.price) || item, paper, 4.5);
  const accent = readable(hex(raw.accent) || heading, paper, 3);
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const fontKeys = Object.keys(FONTS);
  return {
    paper, text, heading, item, price, accent,
    muted: readable(mix(text, paper, 0.35), paper, 4.5),
    rule: mix(text, paper, dark ? 0.75 : 0.82),
    titleFont: pick(raw.title_font, fontKeys, pick(raw.heading_font, fontKeys, "classic-serif")),
    headingFont: pick(raw.heading_font, fontKeys, "classic-serif"),
    // Script faces are for titles only; long text in a script is hard to read on a phone.
    bodyFont: pick(raw.body_font, fontKeys.filter((k) => k !== "script"), "classic-serif"),
    headingCase: pick(raw.heading_case, Object.keys(CASES), "upper"),
    itemCase: pick(raw.item_case, Object.keys(CASES), "as-printed"),
    align: raw.heading_align === "left" ? "left" : "center",
    divider: pick(raw.divider, DIVIDERS, "line"),
    layout: pick(raw.item_layout, LAYOUTS, "stacked"),
    // Menu generator designs (menu-designs.js); see HEADERS etc. above.
    header: pick(raw.header, HEADERS, "plain"),
    nav: pick(raw.nav, NAVS, "pills"),
    section: pick(raw.section, SECTIONS, "rule"),
    texture: pick(raw.texture, TEXTURES, "none"),
    // Page frame: "line" (a thin double rule) or "chalk" (a wooden chalkboard frame). true = "line" (pages from before).
    frame: raw.frame === true || raw.frame === "line" ? "line" : raw.frame === "chalk" ? "chalk" : "none",
    deco: pick(raw.deco, DECOS, "none"),
    dark
  };
}

function styleCss(s) {
  if (!s) return "";
  const dividerCss = {
    line: `border-bottom: 1px solid var(--accent); padding-bottom: 10px;`,
    double: `border-bottom: 3px double var(--accent); padding-bottom: 10px;`,
    dotted: `border-bottom: 2px dotted var(--accent); padding-bottom: 10px;`,
    ornament: `border-bottom: 0; padding-bottom: 0;`,
    star: `border-bottom: 0; padding-bottom: 0;`,
    none: `border-bottom: 0; padding-bottom: 0;`
  }[s.divider];
  const ornament = s.divider === "ornament" || s.divider === "star"
    ? `h2::after { content: "${s.divider === "star" ? "\\2726  \\2726  \\2726" : "\\2766"}"; display: block; margin-top: 6px; font-size: .8em; color: var(--accent); letter-spacing: 0; text-transform: none; white-space: pre; }`
    : "";
  return `
  /* The customer's own menu style (see style.js). */
  :root { --paper: ${s.paper}; --ink: ${s.text}; --muted: ${s.muted}; --rule: ${s.rule}; --primary: ${s.heading}; --accent: ${s.accent}; --item: ${s.item}; --price: ${s.price}; }
  body { font-family: ${FONTS[s.bodyFont]}; font-size: 17px; }
  header { background: var(--paper); color: var(--primary); padding: 40px 20px 18px; border-bottom: 0; }
  h1 { font-family: ${FONTS[s.titleFont]}; font-size: clamp(32px, 9vw, 52px); color: var(--primary); font-weight: ${s.titleFont === "script" ? 400 : 700}; }
  header p { color: var(--accent); opacity: 1; letter-spacing: 4px; }
  header p::before, header p::after { content: ""; display: inline-block; width: 28px; height: 1px; background: var(--accent); vertical-align: middle; margin: 0 10px; }
  .jump { background: ${s.dark ? "color-mix(in srgb, var(--paper) 96%, transparent)" : "color-mix(in srgb, var(--paper) 94%, transparent)"}; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); border-bottom-color: var(--rule); }
  .jump a { background: transparent; border-color: var(--accent); color: var(--primary); font-family: ${FONTS[s.headingFont === "script" ? s.bodyFont : s.headingFont]}; }
  h2 { font-family: ${FONTS[s.headingFont]}; font-weight: ${s.headingFont === "script" ? 400 : 600}; font-size: ${s.headingFont === "script" ? "30px" : "23px"}; text-align: ${s.align}; text-transform: ${CASES[s.headingCase]}; color: var(--primary); letter-spacing: ${s.headingCase === "upper" ? "2px" : "0"}; ${dividerCss} }
  ${ornament}
  li { border-bottom-color: var(--rule); }
  .item { color: var(--item); text-transform: ${CASES[s.itemCase]}; letter-spacing: ${s.itemCase === "upper" ? ".06em" : "0"}; font-weight: 700; }
  .price { color: var(--price); }
  .leader { border-bottom-color: var(--rule); }
  .desc { color: var(--muted); }
  .notes { background: transparent; border-color: var(--rule); color: var(--muted); }
  footer { color: var(--muted); }
  ${structureCss(s)}`;
}

// Garden's header (owner, Dec 27, 2026: a deep green leaf-line background in place of the flat green). Our own drawing,
// a 300px tile that repeats; the picture sent as the model was a stock preview, so it isn't used.
const LEAF_GREEN = "#063a2c";
const LEAVES = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" fill="none" stroke="#175c45" stroke-width="1.1" stroke-linecap="round"><defs><g id="a"><path d="M0 0 10 -7 16 -13 20 -20 23 -26 25 -33 25 -39 24 -46 23 -53 21 -59 18 -66 14 -72 10 -79 5 -85 0 -92 -0 -92 -5 -85 -10 -79 -14 -72 -18 -66 -21 -59 -23 -53 -24 -46 -25 -39 -25 -33 -23 -26 -20 -20 -16 -13 -10 -7 -0 0z" fill="#063a2c" stroke="none"/><path d="M0 4V-92M0 -7q10 -3 17 -12M0 -7q-10 -3 -17 -12M0 -14q11 -3 21 -12M0 -14q-11 -3 -21 -12M0 -21q13 -3 23 -12M0 -21q-13 -3 -23 -12M0 -29q13 -3 23 -12M0 -29q-13 -3 -23 -12M0 -36q12 -3 22 -12M0 -36q-12 -3 -22 -12M0 -43q11 -3 20 -12M0 -43q-11 -3 -20 -12M0 -50q10 -3 18 -12M0 -50q-10 -3 -18 -12M0 -57q8 -3 14 -12M0 -57q-8 -3 -14 -12M0 -64q5 -3 10 -12M0 -64q-5 -3 -10 -12M0 -71q3 -3 5 -12M0 -71q-3 -3 -5 -12M0 -78q1 -3 2 -12M0 -78q-1 -3 -2 -12"/></g><g id="b"><path d="M0 0 7 -5 11 -9 14 -14 16 -19 17 -24 17 -28 17 -33 16 -38 14 -42 12 -47 9 -52 7 -57 4 -61 0 -66 -0 -66 -4 -61 -7 -57 -9 -52 -12 -47 -14 -42 -16 -38 -17 -33 -17 -28 -17 -24 -16 -19 -14 -14 -11 -9 -7 -5 -0 0z" fill="#063a2c" stroke="none"/><path d="M0 4V-66M0 -7q7 -2 13 -9M0 -7q-7 -2 -13 -9M0 -14q8 -2 15 -9M0 -14q-8 -2 -15 -9M0 -20q9 -2 16 -9M0 -20q-9 -2 -16 -9M0 -27q8 -2 15 -9M0 -27q-8 -2 -15 -9M0 -34q7 -2 13 -9M0 -34q-7 -2 -13 -9M0 -41q5 -2 9 -9M0 -41q-5 -2 -9 -9M0 -48q3 -2 5 -9M0 -48q-3 -2 -5 -9M0 -55q1 -2 1 -9M0 -55q-1 -2 -1 -9"/></g></defs><path d="M0 0h300v300H0z" fill="#063a2c" stroke="none"/><use href="#a" transform="translate(11 166) rotate(321)"/><use href="#a" transform="translate(311 166) rotate(321)"/><use href="#b" transform="translate(233 -53) rotate(194)"/><use href="#b" transform="translate(233 247) rotate(194)"/><use href="#b" transform="translate(130 11) rotate(275)"/><use href="#b" transform="translate(130 311) rotate(275)"/><use href="#b" transform="translate(271 195) rotate(183)"/><use href="#a" transform="translate(52 163) rotate(312)"/><use href="#a" transform="translate(352 163) rotate(312)"/><use href="#b" transform="translate(99 161) rotate(322)"/><use href="#a" transform="translate(-21 91) rotate(108)"/><use href="#a" transform="translate(279 91) rotate(108)"/><use href="#a" transform="translate(142 64) rotate(130)"/><use href="#b" transform="translate(-90 21) rotate(80)"/><use href="#b" transform="translate(-90 321) rotate(80)"/><use href="#b" transform="translate(210 21) rotate(80)"/><use href="#b" transform="translate(210 321) rotate(80)"/><use href="#a" transform="translate(93 -20) rotate(277)"/><use href="#a" transform="translate(93 280) rotate(277)"/><use href="#a" transform="translate(393 -20) rotate(277)"/><use href="#a" transform="translate(393 280) rotate(277)"/><use href="#b" transform="translate(215 217) rotate(336)"/><use href="#a" transform="translate(90 90) rotate(7)"/><use href="#a" transform="translate(90 390) rotate(7)"/><use href="#a" transform="translate(18 20) rotate(238)"/><use href="#a" transform="translate(18 320) rotate(238)"/><use href="#a" transform="translate(318 20) rotate(238)"/><use href="#a" transform="translate(318 320) rotate(238)"/><use href="#b" transform="translate(50 52) rotate(2)"/><use href="#b" transform="translate(50 352) rotate(2)"/><use href="#b" transform="translate(216 233) rotate(255)"/><use href="#b" transform="translate(47 200) rotate(104)"/><use href="#b" transform="translate(56 21) rotate(94)"/><use href="#b" transform="translate(56 321) rotate(94)"/><use href="#a" transform="translate(242 178) rotate(251)"/><use href="#a" transform="translate(-18 178) rotate(35)"/><use href="#a" transform="translate(282 178) rotate(35)"/><use href="#b" transform="translate(-52 208) rotate(71)"/><use href="#b" transform="translate(248 208) rotate(71)"/><use href="#b" transform="translate(137 85) rotate(126)"/><use href="#b" transform="translate(124 179) rotate(247)"/><use href="#a" transform="translate(210 87) rotate(260)"/><use href="#a" transform="translate(159 271) rotate(357)"/><use href="#b" transform="translate(-16 -18) rotate(175)"/><use href="#b" transform="translate(-16 282) rotate(175)"/><use href="#b" transform="translate(284 -18) rotate(175)"/><use href="#b" transform="translate(284 282) rotate(175)"/><use href="#a" transform="translate(170 198) rotate(185)"/><use href="#a" transform="translate(47 -66) rotate(159)"/><use href="#a" transform="translate(47 234) rotate(159)"/><use href="#b" transform="translate(121 199) rotate(188)"/><use href="#a" transform="translate(105 134) rotate(295)"/><use href="#a" transform="translate(-67 19) rotate(30)"/><use href="#a" transform="translate(-67 319) rotate(30)"/><use href="#a" transform="translate(233 19) rotate(30)"/><use href="#a" transform="translate(233 319) rotate(30)"/><use href="#b" transform="translate(197 122) rotate(298)"/><use href="#a" transform="translate(159 159) rotate(55)"/><use href="#b" transform="translate(238 134) rotate(190)"/><use href="#a" transform="translate(158 134) rotate(151)"/><use href="#a" transform="translate(-26 13) rotate(15)"/><use href="#a" transform="translate(-26 313) rotate(15)"/><use href="#a" transform="translate(274 13) rotate(15)"/><use href="#a" transform="translate(274 313) rotate(15)"/><use href="#b" transform="translate(84 60) rotate(208)"/><use href="#a" transform="translate(58 87) rotate(345)"/><use href="#a" transform="translate(58 387) rotate(345)"/><use href="#a" transform="translate(172 21) rotate(202)"/><use href="#a" transform="translate(172 321) rotate(202)"/><use href="#a" transform="translate(93 21) rotate(95)"/><use href="#a" transform="translate(93 321) rotate(95)"/><use href="#b" transform="translate(255 100) rotate(214)"/><use href="#b" transform="translate(-47 -22) rotate(73)"/><use href="#b" transform="translate(-47 278) rotate(73)"/><use href="#b" transform="translate(253 -22) rotate(73)"/><use href="#b" transform="translate(253 278) rotate(73)"/><use href="#a" transform="translate(206 -16) rotate(248)"/><use href="#a" transform="translate(206 284) rotate(248)"/><use href="#b" transform="translate(15 58) rotate(100)"/><use href="#b" transform="translate(315 58) rotate(100)"/><use href="#b" transform="translate(86 -66) rotate(231)"/><use href="#b" transform="translate(86 234) rotate(231)"/><use href="#b" transform="translate(132 -18) rotate(158)"/><use href="#b" transform="translate(132 282) rotate(158)"/><use href="#a" transform="translate(207 163) rotate(200)"/><use href="#a" transform="translate(241 67) rotate(350)"/><use href="#a" transform="translate(241 367) rotate(350)"/><use href="#a" transform="translate(14 142) rotate(303)"/><use href="#a" transform="translate(314 142) rotate(303)"/><use href="#a" transform="translate(-92 47) rotate(55)"/><use href="#a" transform="translate(-92 347) rotate(55)"/><use href="#a" transform="translate(208 47) rotate(55)"/><use href="#a" transform="translate(208 347) rotate(55)"/><use href="#b" transform="translate(-30 234) rotate(46)"/><use href="#b" transform="translate(270 234) rotate(46)"/><use href="#b" transform="translate(15 233) rotate(306)"/><use href="#b" transform="translate(315 233) rotate(306)"/><use href="#a" transform="translate(165 248) rotate(39)"/><use href="#a" transform="translate(128 234) rotate(66)"/><use href="#a" transform="translate(121 123) rotate(226)"/><use href="#b" transform="translate(13 208) rotate(315)"/><use href="#b" transform="translate(313 208) rotate(315)"/><use href="#a" transform="translate(175 57) rotate(15)"/><use href="#a" transform="translate(175 357) rotate(15)"/><use href="#a" transform="translate(16 98) rotate(214)"/><use href="#a" transform="translate(316 98) rotate(214)"/><use href="#a" transform="translate(83 201) rotate(228)"/><use href="#a" transform="translate(383 201) rotate(228)"/><use href="#a" transform="translate(67 120) rotate(95)"/><use href="#a" transform="translate(160 84) rotate(249)"/><use href="#a" transform="translate(-25 66) rotate(26)"/><use href="#a" transform="translate(-25 366) rotate(26)"/><use href="#a" transform="translate(275 66) rotate(26)"/><use href="#a" transform="translate(275 366) rotate(26)"/><use href="#b" transform="translate(52 -9) rotate(355)"/><use href="#b" transform="translate(52 291) rotate(355)"/><use href="#b" transform="translate(-20 142) rotate(247)"/><use href="#b" transform="translate(280 142) rotate(247)"/><use href="#b" transform="translate(10 -24) rotate(213)"/><use href="#b" transform="translate(10 276) rotate(213)"/><use href="#b" transform="translate(310 -24) rotate(213)"/><use href="#b" transform="translate(310 276) rotate(213)"/></svg>';
const leafTile = (size) => `${LEAF_GREEN} url("${svg(LEAVES)}") 50% 0 / ${size} ${size}`;

// The structural options: header, section nav, section headings, item layout, paper texture, page frame.
function structureCss(s) {
  const onPrimary = `color: var(--paper); } h1 { color: var(--paper); } header p { color: var(--paper); opacity: .9; } header p::before, header p::after { background: var(--paper); }`;
  const header = {
    plain: "",
    band: `header { background: var(--primary); padding: 34px 20px 28px; ${onPrimary}`,
    arch: `header { background: var(--primary); padding: 38px 20px 44px; border-radius: 0 0 50% 50% / 0 0 34px 34px; ${onPrimary}`,
    leaves: `header { background: ${leafTile("240px")}; padding: 38px 20px 44px; border-radius: 0 0 50% 50% / 0 0 34px 34px; ${onPrimary}`,
    hero: `header { background: radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--accent) 45%, var(--primary)) 0%, var(--primary) 72%); padding: 66px 20px 56px; ${onPrimary} h1 { font-size: clamp(44px, 14vw, 78px); line-height: .95; letter-spacing: -.01em; }`,
    frame: `header { padding: 34px 20px 22px; } h1 { display: inline-block; padding: 16px 28px 14px; border: 4px double var(--accent); } header p { margin-top: 14px; }`,
    split: `header { text-align: left; max-width: 760px; margin: 0 auto; padding: 30px 22px 20px; border-bottom: 4px solid var(--primary); display: grid; grid-template-columns: auto 1fr; column-gap: 16px; align-items: center; } header:not(:has(img)) { display: block; } header img { grid-row: span 2; margin: 0; max-height: 72px; max-width: 46vw; } h1 { font-size: clamp(38px, 11vw, 64px); line-height: 1; letter-spacing: -.02em; font-weight: 800; } header p { margin-top: 6px; letter-spacing: .2em; } header p::before, header p::after { display: none; } header:has(h1.name-hidden) { display: block; text-align: center; } header:has(h1.name-hidden) img { margin: 0 auto 10px; }`,
    ticket: `header { position: relative; background: var(--primary); padding: 34px 20px 46px; ${onPrimary} header::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 16px; background: repeating-conic-gradient(var(--primary) 0 25%, var(--paper) 0 50%) 0 0 / 16px 16px; }`,
    minimal: `header { padding: 72px 20px 34px; } h1 { font-weight: 400; font-size: clamp(26px, 7.5vw, 40px); letter-spacing: .22em; text-transform: uppercase; } header p { margin-top: 14px; letter-spacing: .5em; font-size: 11px; }`,
    // Dec 15, 2026 (owner: "12 templates for the menus like there are for websites"): a split cloth curtain, a striped
    // shop awning, and a newspaper's front-page title between rules.
    // The curtain's slits and the awning are header background, with an empty block holding their space, so the name
    // stays clear of them in the print layouts too (those set their own header padding).
    noren: `header { background: repeating-linear-gradient(90deg, transparent 0 calc(20% - 5px), var(--paper) calc(20% - 5px) 20%) 0 100% / calc(100% + 5px) 34px no-repeat, var(--primary); padding: 40px 20px 18px; color: var(--paper); } h1 { color: var(--paper); letter-spacing: .08em; } header p { color: var(--paper); opacity: .9; } header p::before, header p::after { background: var(--paper); } header::after { content: ""; display: block; flex: none; height: 44px; }`,
    awning: `header { background: radial-gradient(circle at 50% 0, var(--primary) 0 15.5px, transparent 16px) 0 38px / 64px 16px repeat-x, radial-gradient(circle at 50% 0, color-mix(in srgb, var(--primary) 16%, var(--paper)) 0 15.5px, transparent 16px) 32px 38px / 64px 16px repeat-x, repeating-linear-gradient(90deg, var(--primary) 0 32px, color-mix(in srgb, var(--primary) 16%, var(--paper)) 32px 64px) 16px 0 / 64px 38px repeat-x, var(--paper); padding: 22px 20px 20px; } header::before { content: ""; display: block; flex: none; height: 54px; } h1 { font-size: clamp(40px, 12vw, 66px); }`,
    masthead: `header { width: 100%; max-width: 900px; margin: 0 auto; padding: 26px 20px 0; } h1 { border-top: 5px solid var(--primary); padding: 16px 0 12px; font-size: clamp(38px, 11.5vw, 72px); line-height: 1; letter-spacing: -.02em; } header p { margin: 0; padding: 7px 0; border-top: 1px solid var(--primary); border-bottom: 3px double var(--primary); color: var(--ink); letter-spacing: .3em; font-size: 12px; } header p::before, header p::after { display: none; }`
  }[s.header];
  // Centred when the sections fit; scrolls sideways when they don't (auto margins, unlike justify-content: center,
  // never push the first section off screen).
  const nav = `.jump { justify-content: flex-start; } .jump a:first-child { margin-left: auto; } .jump a:last-child { margin-right: auto; } ` + {
    pills: "",
    tabs: `.jump { gap: 6px; padding: 4px 14px 0; } .jump a { border: 0; border-bottom: 3px solid transparent; border-radius: 0; padding: 12px 10px 9px; text-transform: uppercase; letter-spacing: .1em; font-size: 12.5px; } .jump a:hover, .jump a:focus-visible { border-bottom-color: var(--accent); }`,
    links: `.jump { gap: 0; padding: 12px 16px; } .jump a { border: 0; border-radius: 0; padding: 4px 2px; font-weight: 500; font-style: italic; font-size: 15px; } .jump a + a::before { content: "\\00B7"; display: inline-block; margin: 0 12px; color: var(--accent); font-style: normal; }`,
    chips: `.jump a { background: var(--primary); border-color: var(--primary); color: var(--paper); border-radius: 4px; text-transform: uppercase; letter-spacing: .12em; font-size: 12px; padding: 8px 12px; }`,
    bar: `.jump { background: var(--item); border-bottom: 0; } .jump a { background: transparent; border-color: color-mix(in srgb, var(--paper) 55%, transparent); color: var(--paper); text-transform: uppercase; letter-spacing: .08em; font-size: 13px; }`
  }[s.nav];
  const reset = `border: 0; padding-bottom: 0;`;
  const section = {
    rule: "",
    banner: `h2 { ${reset} background: var(--primary); color: var(--paper); padding: 10px 14px; text-align: center; margin-bottom: 8px; }`,
    label: `h2 { ${reset} display: table; margin: 0 ${s.align === "left" ? "0" : "auto"} 16px; padding: 9px 20px 8px; border: 2px solid var(--accent); font-size: 19px; }`,
    fill: `h2 { ${reset} display: table; margin: 0 ${s.align === "left" ? "0" : "auto"} 14px; padding: 8px 18px; border-radius: 999px; background: var(--primary); color: var(--paper); font-size: 18px; }`,
    side: `h2 { ${reset} text-align: left; border-left: 6px solid var(--accent); padding: 4px 0 4px 14px; }`,
    numbered: `.menu-content { counter-reset: mm-section; } h2 { counter-increment: mm-section; text-align: left; display: flex; align-items: baseline; gap: 14px; border-bottom: 1px solid var(--rule); padding-bottom: 10px; } h2::before { content: counter(mm-section, decimal-leading-zero); font-size: 1.9em; line-height: 1; font-weight: 800; color: var(--accent); letter-spacing: 0; }`,
    short: `h2 { ${reset} } h2::after { content: ""; display: block; width: 46px; height: 3px; margin: 10px ${s.align === "left" ? "0" : "auto"} 0; background: var(--accent); }`,
    seal: `h2 { ${reset} display: flex; align-items: center; gap: 12px; text-align: left; } h2::before { content: ""; flex: none; width: 16px; height: 16px; border-radius: 50%; background: var(--accent); } h2::after { content: ""; flex: 1; height: 1px; background: var(--primary); opacity: .45; }`,
    bracket: `h2 { ${reset} display: flex; align-items: center; justify-content: center; gap: 14px; } h2::before, h2::after { content: ""; flex: 1; min-width: 14px; height: 7px; border-top: 2px solid var(--accent); border-bottom: 2px solid var(--accent); }`,
    kicker: `h2 { ${reset} text-align: left; border-top: 3px solid var(--primary); padding-top: 9px; margin-bottom: 6px; }`
  }[s.section];
  const card = `background: color-mix(in srgb, var(--paper) ${s.dark ? "88%" : "93%"}, var(--ink)); border: 1px solid var(--rule); border-radius: 12px; padding: 14px 16px;`;
  const items = {
    stacked: "",
    inline: `li { padding: 10px 0; } li:has(.desc) .row .leader { display: none; } li:has(.desc) .row { display: block; } li:has(.desc) .row .price { float: right; margin-left: 12px; } li:has(.desc) .desc { margin-top: 2px; }`,
    cards: `ul { display: grid; gap: 12px; } li, li:last-child { ${card} } .leader { visibility: hidden; }`,
    grid: `main { max-width: 900px; } ul { display: grid; gap: 12px; } @media (min-width: 600px) { ul { grid-template-columns: 1fr 1fr; } } li, li:last-child { ${card} border-radius: 6px; border-top: 4px solid var(--accent); } .row { align-items: flex-start; } .leader { visibility: hidden; }`,
    centered: `li { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 16px 0; border-bottom: 0; } .row { display: contents; } .leader { display: none; } .item { order: 0; } .desc { order: 1; max-width: 32em; margin-top: 4px; font-style: italic; } .price { order: 2; margin-top: 6px; font-weight: 500; letter-spacing: .06em; }`,
    board: `li { padding: 14px 0; border-bottom: 2px dashed var(--rule); } .row { align-items: center; } .item { font-size: 1.18em; } .price { font-size: 1.4em; font-weight: 800; } .leader { visibility: hidden; }`,
    badge: `.leader { visibility: hidden; } .row { align-items: center; } .price { background: var(--price); color: var(--paper); border-radius: 999px; padding: 3px 11px; font-size: .92em; }`,
    // Two newspaper columns with a rule between them (one column on a phone).
    columns: `main { max-width: 900px; } li { padding: 10px 0; break-inside: avoid; } .desc { font-size: 14.5px; } @media (min-width: 600px) { ul { column-count: 2; column-gap: 36px; column-rule: 1px solid var(--rule); } }`,
    // The price stands in its own column on the left, the dish and its description beside it.
    slip: `.menu-section li { padding-left: calc(3.9em + 12px); } .row { gap: 8px 12px; } .leader { display: none; } .row .item { flex: 0 1 auto; } .row .price { order: -1; flex: 0 0 3.9em; margin-left: calc(-3.9em - 12px); white-space: normal; overflow-wrap: anywhere; } .row .price.mm-sizes { order: 3; flex: 1 0 100%; flex-direction: row; flex-wrap: wrap; justify-content: flex-start; gap: 0 16px; margin-left: 0; text-align: left; } .desc { font-size: 1em; line-height: 1.45; }`
  }[s.layout];
  const texture = {
    none: "",
    dots: `body { background-image: radial-gradient(color-mix(in srgb, var(--ink) 10%, transparent) 1px, transparent 1.6px); background-size: 18px 18px; }`,
    lines: `body { background-image: repeating-linear-gradient(0deg, transparent 0 31px, color-mix(in srgb, var(--accent) 13%, transparent) 31px 32px); }`,
    // Chalk: erased smudges and a fine dust over the slate (no rings: owner, Nov 7, 2026).
    chalk: `body { background-image: radial-gradient(60% 40% at 18% 12%, rgba(255,255,255,.10), transparent 70%), radial-gradient(50% 35% at 85% 45%, rgba(255,255,255,.08), transparent 70%), radial-gradient(55% 30% at 30% 85%, rgba(255,255,255,.07), transparent 70%), radial-gradient(rgba(255,255,255,.06) 1px, transparent 1.5px); background-size: auto, auto, auto, 5px 5px; background-attachment: fixed; }`,
    grid: `body { background-image: linear-gradient(color-mix(in srgb, var(--accent) 9%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--accent) 9%, transparent) 1px, transparent 1px); background-size: 26px 26px; }`,
    snow: `body { background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><g fill="#fff"><circle cx="12" cy="18" r="2.2" opacity=".55"/><circle cx="70" cy="9" r="1.4" opacity=".45"/><circle cx="118" cy="30" r="2.6" opacity=".5"/><circle cx="40" cy="62" r="1.6" opacity=".4"/><circle cx="96" cy="78" r="2" opacity=".5"/><circle cx="22" cy="110" r="1.3" opacity=".4"/><circle cx="62" cy="126" r="2.4" opacity=".5"/><circle cx="130" cy="118" r="1.5" opacity=".45"/></g></svg>')}"); background-size: 140px 140px; background-attachment: fixed; }`,
    // Snowflakes (Winter Lights, owner Nov 12, 2026: "snowflakes instead of stars"): six-armed flakes in white.
    snowflakes: `body { background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176"><g fill="none" stroke="#fff" stroke-linecap="round"><path d="M15.0 28.0L37.0 28.0M20.5 18.5L31.5 37.5M31.5 18.5L20.5 37.5M32.8 28.0L35.2 25.7M32.8 28.0L35.2 30.3M29.4 33.9L32.6 34.8M29.4 33.9L28.6 37.1M22.6 33.9L23.4 37.1M22.6 33.9L19.4 34.8M19.2 28.0L16.8 30.3M19.2 28.0L16.8 25.7M22.6 22.1L19.4 21.2M22.6 22.1L23.4 18.9M29.4 22.1L28.6 18.9M29.4 22.1L32.6 21.2" stroke-width="1.3" opacity=".34"/><path d="M111.0 52.0L125.0 52.0M114.5 45.9L121.5 58.1M121.5 45.9L114.5 58.1M122.3 52.0L123.8 50.5M122.3 52.0L123.8 53.5M120.2 55.8L122.2 56.3M120.2 55.8L119.6 57.8M115.8 55.8L116.4 57.8M115.8 55.8L113.8 56.3M113.7 52.0L112.2 53.5M113.7 52.0L112.2 50.5M115.8 48.2L113.8 47.7M115.8 48.2L116.4 46.2M120.2 48.2L119.6 46.2M120.2 48.2L122.2 47.7" stroke-width="1.1" opacity=".28"/><path d="M57.0 104.0L83.0 104.0M63.5 92.7L76.5 115.3M76.5 92.7L63.5 115.3M78.1 104.0L80.8 101.2M78.1 104.0L80.8 106.8M74.0 111.0L77.8 112.0M74.0 111.0L73.0 114.7M66.0 111.0L67.0 114.7M66.0 111.0L62.2 112.0M61.9 104.0L59.2 106.8M61.9 104.0L59.2 101.2M66.0 97.0L62.2 96.0M66.0 97.0L67.0 93.3M74.0 97.0L73.0 93.3M74.0 97.0L77.8 96.0" stroke-width="1.4" opacity=".26"/><path d="M142.0 138.0L158.0 138.0M146.0 131.1L154.0 144.9M154.0 131.1L146.0 144.9M155.0 138.0L156.7 136.3M155.0 138.0L156.7 139.7M152.5 142.3L154.8 142.9M152.5 142.3L151.9 144.6M147.5 142.3L148.1 144.6M147.5 142.3L145.2 142.9M145.0 138.0L143.3 139.7M145.0 138.0L143.3 136.3M147.5 133.7L145.2 133.1M147.5 133.7L148.1 131.4M152.5 133.7L151.9 131.4M152.5 133.7L154.8 133.1" stroke-width="1.1" opacity=".3"/><path d="M12.0 150.0L24.0 150.0M15.0 144.8L21.0 155.2M21.0 144.8L15.0 155.2M21.7 150.0L23.0 148.7M21.7 150.0L23.0 151.3M19.9 153.2L21.6 153.7M19.9 153.2L19.4 155.0M16.1 153.2L16.6 155.0M16.1 153.2L14.4 153.7M14.3 150.0L13.0 151.3M14.3 150.0L13.0 148.7M16.1 146.8L14.4 146.3M16.1 146.8L16.6 145.0M19.9 146.8L19.4 145.0M19.9 146.8L21.6 146.3" stroke-width="1" opacity=".24"/></g><circle cx="92" cy="18" r="1.4" fill="#fff" opacity=".3"/><circle cx="48" cy="66" r="1.2" fill="#fff" opacity=".28"/><circle cx="132" cy="96" r="1.5" fill="#fff" opacity=".3"/><circle cx="100" cy="158" r="1.2" fill="#fff" opacity=".28"/></svg>')}"); background-size: 176px 176px; background-attachment: fixed; }`,
    stars: `body { background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><g fill="#f3d58a"><path d="M20 14l1.6 4.4L26 20l-4.4 1.6L20 26l-1.6-4.4L14 20l4.4-1.6z" opacity=".55"/><path d="M110 40l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z" opacity=".5"/><path d="M60 96l1.3 3.5 3.5 1.3-3.5 1.3-1.3 3.5-1.3-3.5-3.5-1.3 3.5-1.3z" opacity=".45"/><circle cx="140" cy="120" r="1.3" opacity=".6"/><circle cx="84" cy="22" r="1" opacity=".6"/><circle cx="30" cy="140" r="1.2" opacity=".5"/><circle cx="132" cy="80" r=".9" opacity=".6"/></g></svg>')}"); background-size: 160px 160px; background-attachment: fixed; }`,
    bubbles: `body { background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="150" height="190"><g fill="none" stroke="#c9a65a" stroke-width="1.2"><circle cx="20" cy="170" r="5" opacity=".35"/><circle cx="34" cy="130" r="3" opacity=".3"/><circle cx="26" cy="96" r="2" opacity=".28"/><circle cx="110" cy="60" r="6" opacity=".3"/><circle cx="122" cy="24" r="3.5" opacity=".28"/><circle cx="80" cy="150" r="2.5" opacity=".3"/></g></svg>')}"); background-size: 150px 190px; background-attachment: fixed; }`,
    confetti: `body { background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect x="14" y="20" width="9" height="4" rx="1" fill="#ffd166" transform="rotate(25 18 22)" opacity=".7"/><rect x="120" y="14" width="8" height="4" rx="1" fill="#ef476f" transform="rotate(-30 124 16)" opacity=".7"/><rect x="70" y="70" width="9" height="4" rx="1" fill="#06d6a0" transform="rotate(60 74 72)" opacity=".6"/><rect x="150" y="110" width="8" height="4" rx="1" fill="#ffd166" transform="rotate(-50 154 112)" opacity=".7"/><rect x="30" y="140" width="9" height="4" rx="1" fill="#118ab2" transform="rotate(15 34 142)" opacity=".7"/><circle cx="100" cy="150" r="2.5" fill="#ef476f" opacity=".6"/><circle cx="50" cy="96" r="2" fill="#ffd166" opacity=".6"/><circle cx="160" cy="60" r="2" fill="#06d6a0" opacity=".6"/></svg>')}"); background-size: 180px 180px; background-attachment: fixed; }`
  }[s.texture];
  const frame = s.frame === "chalk"
    ? `body { margin: 0; border: 16px ridge #74492a; min-height: 100vh; box-shadow: inset 0 0 0 3px #3a2414, inset 0 0 70px rgba(0,0,0,.55); } header { background: transparent; } body, h1, h2, .item, .price, .desc, .jump a { text-shadow: 0 0 1px rgba(255,255,255,.35), 0 0 6px rgba(255,255,255,.08); } h2 { border-bottom-style: dashed; } li { border-bottom-style: dashed; } .jump { background: color-mix(in srgb, var(--paper) 93%, transparent); border-bottom: 2px dashed var(--rule); } .jump a { background: transparent; color: var(--primary); border: 2px solid var(--accent); border-radius: 999px 820px 900px 760px / 760px 900px 820px 999px; } footer { color: var(--muted); }`
    : s.frame === "line" ? `main { margin: 22px max(14px, calc((100% - 720px) / 2)); padding: 10px 22px 40px; border: 1px solid var(--accent); outline: 1px solid var(--accent); outline-offset: 5px; background: var(--paper); }` : "";
  return [header, nav, section, items, texture, frame, decoCss(s.deco)].filter(Boolean).join("\n  ");
}

const svg = (markup) => `data:image/svg+xml,${encodeURIComponent(markup)}`;
// Holiday decorations: a strip under the header (holly, garland), striped edges (candy cane), baubles hanging from the
// top of the header, or bursts at its corners (fireworks).
function decoCss(deco) {
  const strip = (markup, h) => `header + .jump, header { position: relative; } main::before { content: ""; display: block; height: ${h}px; margin: 0 0 18px; background: url("${svg(markup)}") repeat-x center / auto ${h}px; }`;
  return {
    none: "",
    holly: strip('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="34"><g transform="translate(48 17)"><path d="M0 0C-8-12-26-12-36-4c8 0 10 6 6 10C-22 2-12 4 0 0z" fill="#1f6b3a"/><path d="M0 0C8-12 26-12 36-4c-8 0-10 6-6 10C22 2 12 4 0 0z" fill="#2a8048"/><circle cx="-4" cy="2" r="4.2" fill="#c8323b"/><circle cx="4" cy="3" r="4.2" fill="#b0252e"/><circle cx="0" cy="-4" r="4.2" fill="#d9434b"/></g></svg>', 34),
    // A string of small lights in white, silver and pale blue (Winter Lights, Nov 12, 2026): no holiday symbol.
    lights: strip('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="30"><path d="M0 5Q24 19 48 5T96 5" fill="none" stroke="#9fb3d6" stroke-width="1.6"/><g><circle cx="12" cy="13" r="8" fill="#ffffff" opacity=".18"/><circle cx="12" cy="13" r="4" fill="#ffffff"/><circle cx="36" cy="13" r="8" fill="#8fc1ff" opacity=".22"/><circle cx="36" cy="13" r="4" fill="#8fc1ff"/><circle cx="60" cy="13" r="8" fill="#ffffff" opacity=".18"/><circle cx="60" cy="13" r="4" fill="#dfe6f2"/><circle cx="84" cy="13" r="8" fill="#8fc1ff" opacity=".22"/><circle cx="84" cy="13" r="4" fill="#bcd4f7"/></g></svg>', 30),
    garland: strip('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="30"><path d="M0 6Q40 30 80 6" fill="none" stroke="#2a6b3f" stroke-width="7" stroke-linecap="round"/><path d="M0 6Q40 30 80 6" fill="none" stroke="#3f8a55" stroke-width="2" stroke-dasharray="2 5"/><circle cx="40" cy="18" r="4.5" fill="#e2bf72"/><circle cx="18" cy="13" r="3" fill="#c8323b"/><circle cx="62" cy="13" r="3" fill="#c8323b"/></svg>', 30),
    candycane: `header { border-top: 12px solid #c62828; border-bottom: 12px solid #c62828; border-image: repeating-linear-gradient(45deg, #c62828 0 10px, #ffffff 10px 20px, #1f6b3a 20px 30px, #ffffff 30px 40px) 12; }`,
    baubles: `header { padding-top: 92px !important; background-image: url("${svg('<svg xmlns="http://www.w3.org/2000/svg" width="210" height="84"><g stroke="#d8c38f" stroke-width="1.2"><line x1="30" y1="0" x2="30" y2="40"/><line x1="105" y1="0" x2="105" y2="62"/><line x1="180" y1="0" x2="180" y2="30"/></g><circle cx="30" cy="50" r="11" fill="#c8323b"/><rect x="26" y="37" width="8" height="4" fill="#d8c38f"/><circle cx="105" cy="72" r="11" fill="#e2bf72"/><rect x="101" y="59" width="8" height="4" fill="#d8c38f"/><circle cx="180" cy="40" r="11" fill="#2e7d4f"/><rect x="176" y="27" width="8" height="4" fill="#d8c38f"/><circle cx="26" cy="46" r="3" fill="#fff" opacity=".45"/><circle cx="101" cy="68" r="3" fill="#fff" opacity=".45"/><circle cx="176" cy="36" r="3" fill="#fff" opacity=".45"/></svg>')}"); background-repeat: repeat-x; background-position: center top; background-size: auto 84px; }`,
    fireworks: (() => {
      const burst = (c) => `<g stroke="${c}" stroke-width="2.2" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${(50 + 12 * Math.cos(a)).toFixed(1)}" y1="${(50 + 12 * Math.sin(a)).toFixed(1)}" x2="${(50 + 40 * Math.cos(a)).toFixed(1)}" y2="${(50 + 40 * Math.sin(a)).toFixed(1)}"/>`; }).join("")}</g><g fill="${c}">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6 + Math.PI / 12; return `<circle cx="${(50 + 30 * Math.cos(a)).toFixed(1)}" cy="${(50 + 30 * Math.sin(a)).toFixed(1)}" r="1.6"/>`; }).join("")}</g>`;
      const left = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${burst("#e2bf72")}</svg>`);
      const right = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">${burst("#f2e3b8")}</svg>`);
      return `header { padding-top: 104px !important; background-image: url("${left}"), url("${right}"); background-repeat: no-repeat; background-position: calc(50% - 64px) 10px, calc(50% + 70px) 34px; background-size: 84px, 60px; }`;
    })()
  }[deco] || "";
}

function styleMeta(s) {
  if (!s) return "";
  return `<meta name="mm-style" content="${JSON.stringify(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`;
}

// Accepts the reader's raw style or a theme already made by normalizeStyle (stored in a page), and returns a theme.
function toStyle(value) {
  if (!value || typeof value !== "object") return null;
  if (!value.titleFont) return normalizeStyle(value);
  return normalizeStyle({
    paper: value.paper, text: value.text, heading: value.heading, item: value.item, price: value.price, accent: value.accent,
    title_font: value.titleFont, heading_font: value.headingFont, body_font: value.bodyFont, heading_case: value.headingCase,
    item_case: value.itemCase, heading_align: value.align, divider: value.divider, item_layout: value.layout, header: value.header,
    nav: value.nav, section: value.section, texture: value.texture, frame: value.frame, deco: value.deco
  });
}

function readStyleMeta(html) {
  const m = /<meta name="mm-style" content="([^"]*)">/.exec(String(html || ""));
  if (!m) return null;
  try {
    return toStyle(JSON.parse(m[1].replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&")));
  } catch {
    return null;
  }
}

export { LEAF_GREEN, leafTile, FONTS, normalizeStyle, toStyle, styleCss, styleMeta, readStyleMeta, contrast, luminance, mix };
