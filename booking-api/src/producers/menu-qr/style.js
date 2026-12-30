// The look of the customer's own menu, carried onto the phone menu (owner, Nov 5, 2026: generated menus looked
// "remedial" next to the printed ones). The menu reader reports a few design facts (paper color, text colors,
// kind of typeface, capitals, alignment, dividers); this turns them into a safe theme over the standard page.
//   normalizeStyle(raw)      -> style | null   only known values, colors forced to readable contrast
//   styleCss(style)          -> CSS text appended after the standard page styles
//   styleMeta(style) / readStyleMeta(html)   keep the theme in the page so Menu Care updates keep it too
// Fonts are system font stacks (no downloads: the hosted menu's security policy blocks outside stylesheets), chosen
// so iPhones and Macs show a close match and other devices a sensible fallback.

import { SKIN_KEYS, fontFaces, skinCss, webFontStacks } from "./skins.js";

const FONTS = {
  ...webFontStacks,   // the website designs' typefaces (skins.js); the menu reader never picks these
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
  // Bistro (owner, Dec 30, 2026: "make it so the teal color changes by the color chosen"): the banner, buttons, borders,
  // page tint, prices and headings all come from the one highlight color.
  const bistro = raw.skin === "bistro" ? hex(raw.accent) || "#0f766e" : "";
  const paper = bistro ? mix(bistro, "#ffffff", 0.91) : hex(raw.paper) || "#fbf8f3";
  const dark = luminance(paper) < 0.25;
  const text = readable(hex(raw.text) || (dark ? "#f4efe6" : "#1d1d1b"), paper, 7);
  const heading = readable(bistro || hex(raw.heading) || text, paper, 4.5);
  const item = readable(hex(raw.item) || text, paper, 4.5);
  const price = readable(bistro || hex(raw.price) || item, paper, 4.5);
  // Bistro keeps the chosen color as it is: its banner and buttons pick black or white text to suit it (skins.js).
  const accent = bistro || readable(hex(raw.accent) || heading, paper, 3);
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const fontKeys = Object.keys(FONTS);
  return {
    paper, text, heading, item, price, accent,
    muted: readable(mix(text, paper, 0.35), paper, 5),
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
    // A website design drawn over the menu page (skins.js); "" for every other design.
    skin: pick(raw.skin, SKIN_KEYS, ""),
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
  ${fontFaces([s.titleFont, s.headingFont, s.bodyFont])}
  :root { ${s.skin ? `--body-font: ${FONTS[s.bodyFont]}; --head-font: ${FONTS[s.headingFont]}; ` : ""}--paper: ${s.paper}; --ink: ${s.text}; --muted: ${s.muted}; --rule: ${s.rule}; --primary: ${s.heading}; --accent: ${s.accent}; --item: ${s.item}; --price: ${s.price}; }
  body { font-family: ${FONTS[s.bodyFont]}; font-size: 17px; }
  header { background: var(--paper); color: var(--primary); padding: 40px 20px 18px; border-bottom: 0; }
  h1 { font-family: ${FONTS[s.titleFont]}; font-size: clamp(32px, 9vw, 52px); color: var(--primary); font-weight: ${s.titleFont === "script" ? 400 : 700}; }
  header p { color: ${readable(s.accent, s.paper, 4.5)}; opacity: 1; letter-spacing: 4px; }
  /* Text on the chosen color is black or white, whichever reads better (owner, Dec 30, 2026). */
  .sold-tag { color: ${contrast("#000000", s.accent) >= contrast("#ffffff", s.accent) ? "#000000" : "#ffffff"}; }
  .allergen-chart .chart-sec th { color: var(--ink); }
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
// a 420px tile that repeats; the picture sent as the model was a stock preview, so it isn't used.
const LEAF_GREEN = "#063a2c";
const LEAVES = '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" fill="none" stroke="#155d46" stroke-width="1.3" stroke-linecap="round"><defs><g id="a"><path d="M0 0 14 -13 22 -26 28 -38 30 -51 29 -64 26 -77 21 -90 15 -102 8 -115 0 -128 -8 -115 -15 -102 -21 -90 -26 -77 -29 -64 -30 -51 -28 -38 -22 -26 -14 -13z" fill="#063a2c" stroke="none"/><path d="M1.6 -2q13 -7 22 -25M-1.6 -2q-13 -7 -22 -25M1.6 -9q15 -7 24 -25M-1.6 -9q-15 -7 -24 -25M1.6 -16q16 -7 26 -24M-1.6 -16q-16 -7 -26 -24M1.6 -23q16 -6 27 -23M-1.6 -23q-16 -6 -27 -23M1.6 -31q17 -6 28 -22M-1.6 -31q-17 -6 -28 -22M1.6 -38q17 -6 28 -21M-1.6 -38q-17 -6 -28 -21M1.6 -45q16 -6 27 -21M-1.6 -45q-16 -6 -27 -21M1.6 -52q16 -6 26 -20M-1.6 -52q-16 -6 -26 -20M1.6 -59q14 -5 24 -19M-1.6 -59q-14 -5 -24 -19M1.6 -66q13 -5 22 -18M-1.6 -66q-13 -5 -22 -18M1.6 -73q12 -5 19 -18M-1.6 -73q-12 -5 -19 -18M1.6 -80q10 -5 17 -17M-1.6 -80q-10 -5 -17 -17M1.6 -87q8 -4 13 -16M-1.6 -87q-8 -4 -13 -16M1.6 -95q6 -4 10 -15M-1.6 -95q-6 -4 -10 -15M1.6 -102q4 -4 7 -14M-1.6 -102q-4 -4 -7 -14M1.6 -109q2 -4 3 -14M-1.6 -109q-2 -4 -3 -14"/></g><g id="b"><path d="M0 0 10 -10 18 -19 24 -29 26 -38 27 -48 25 -58 21 -67 15 -77 8 -86 0 -96 -8 -86 -15 -77 -21 -67 -25 -58 -27 -48 -26 -38 -24 -29 -18 -19 -10 -10z" fill="#063a2c" stroke="none"/><path d="M1.6 -2q12 -6 20 -23M-1.6 -2q-12 -6 -20 -23M1.6 -10q14 -6 23 -22M-1.6 -10q-14 -6 -23 -22M1.6 -17q15 -6 25 -21M-1.6 -17q-15 -6 -25 -21M1.6 -24q15 -6 25 -20M-1.6 -24q-15 -6 -25 -20M1.6 -32q15 -5 25 -19M-1.6 -32q-15 -5 -25 -19M1.6 -39q14 -5 23 -18M-1.6 -39q-14 -5 -23 -18M1.6 -47q12 -5 21 -17M-1.6 -47q-12 -5 -21 -17M1.6 -54q11 -4 18 -16M-1.6 -54q-11 -4 -18 -16M1.6 -61q8 -4 14 -15M-1.6 -61q-8 -4 -14 -15M1.6 -69q6 -4 10 -14M-1.6 -69q-6 -4 -10 -14M1.6 -76q3 -4 5 -13M-1.6 -76q-3 -4 -5 -13"/></g><g id="c"><path d="M0 0 9 -10 14 -21 18 -31 19 -42 18 -52 17 -62 13 -73 9 -83 5 -94 0 -104 -5 -94 -9 -83 -13 -73 -17 -62 -18 -52 -19 -42 -18 -31 -14 -21 -9 -10z" fill="#063a2c" stroke="none"/><path d="M1.6 -2q8 -5 13 -17M-1.6 -2q-8 -5 -13 -17M1.6 -8q9 -5 15 -17M-1.6 -8q-9 -5 -15 -17M1.6 -15q10 -5 16 -16M-1.6 -15q-10 -5 -16 -16M1.6 -21q10 -4 17 -16M-1.6 -21q-10 -4 -17 -16M1.6 -28q11 -4 18 -15M-1.6 -28q-11 -4 -18 -15M1.6 -34q10 -4 17 -14M-1.6 -34q-10 -4 -17 -14M1.6 -41q10 -4 17 -14M-1.6 -41q-10 -4 -17 -14M1.6 -47q9 -4 16 -13M-1.6 -47q-9 -4 -16 -13M1.6 -54q9 -4 14 -13M-1.6 -54q-9 -4 -14 -13M1.6 -60q8 -3 13 -12M-1.6 -60q-8 -3 -13 -12M1.6 -67q6 -3 11 -11M-1.6 -67q-6 -3 -11 -11M1.6 -73q5 -3 8 -11M-1.6 -73q-5 -3 -8 -11M1.6 -80q4 -3 6 -10M-1.6 -80q-4 -3 -6 -10M1.6 -86q2 -3 3 -10M-1.6 -86q-2 -3 -3 -10"/></g></defs><path d="M0 0h420v420H0z" fill="#063a2c" stroke="none"/><use href="#a" transform="translate(80 220) rotate(185)"/><use href="#a" transform="translate(109 128) rotate(307)"/><use href="#a" transform="translate(529 128) rotate(307)"/><use href="#a" transform="translate(200 237) rotate(55)"/><use href="#a" transform="translate(74 179) rotate(296)"/><use href="#a" transform="translate(494 179) rotate(296)"/><use href="#a" transform="translate(-11 290) rotate(174)"/><use href="#a" transform="translate(409 290) rotate(174)"/><use href="#a" transform="translate(279 204) rotate(334)"/><use href="#a" transform="translate(-44 274) rotate(45)"/><use href="#a" transform="translate(376 274) rotate(45)"/><use href="#a" transform="translate(197 345) rotate(336)"/><use href="#a" transform="translate(398 120) rotate(254)"/><use href="#a" transform="translate(176 148) rotate(148)"/><use href="#a" transform="translate(218 81) rotate(232)"/><use href="#a" transform="translate(265 -1) rotate(350)"/><use href="#a" transform="translate(265 419) rotate(350)"/><use href="#a" transform="translate(-35 -21) rotate(147)"/><use href="#a" transform="translate(-35 399) rotate(147)"/><use href="#a" transform="translate(385 -21) rotate(147)"/><use href="#a" transform="translate(385 399) rotate(147)"/><use href="#a" transform="translate(14 36) rotate(225)"/><use href="#a" transform="translate(434 36) rotate(225)"/><use href="#a" transform="translate(145 39) rotate(11)"/><use href="#a" transform="translate(145 459) rotate(11)"/><use href="#a" transform="translate(112 23) rotate(331)"/><use href="#a" transform="translate(112 443) rotate(331)"/><use href="#a" transform="translate(81 -14) rotate(154)"/><use href="#a" transform="translate(81 406) rotate(154)"/><use href="#a" transform="translate(358 251) rotate(287)"/><use href="#b" transform="translate(176 66) rotate(45)"/><use href="#b" transform="translate(176 486) rotate(45)"/><use href="#a" transform="translate(106 102) rotate(174)"/><use href="#a" transform="translate(318 -37) rotate(256)"/><use href="#a" transform="translate(318 383) rotate(256)"/><use href="#c" transform="translate(257 117) rotate(353)"/><use href="#a" transform="translate(327 282) rotate(258)"/><use href="#a" transform="translate(79 266) rotate(26)"/><use href="#b" transform="translate(0 307) rotate(40)"/><use href="#b" transform="translate(420 307) rotate(40)"/><use href="#a" transform="translate(293 343) rotate(57)"/><use href="#c" transform="translate(-8 249) rotate(331)"/><use href="#c" transform="translate(412 249) rotate(331)"/><use href="#c" transform="translate(205 272) rotate(11)"/><use href="#c" transform="translate(364 201) rotate(257)"/><use href="#a" transform="translate(21 405) rotate(48)"/><use href="#b" transform="translate(354 53) rotate(257)"/><use href="#b" transform="translate(72 290) rotate(270)"/><use href="#b" transform="translate(492 290) rotate(270)"/><use href="#a" transform="translate(-13 177) rotate(339)"/><use href="#a" transform="translate(407 177) rotate(339)"/><use href="#a" transform="translate(148 76) rotate(276)"/><use href="#b" transform="translate(198 -4) rotate(232)"/><use href="#b" transform="translate(198 416) rotate(232)"/><use href="#c" transform="translate(-27 287) rotate(178)"/><use href="#c" transform="translate(393 287) rotate(178)"/><use href="#b" transform="translate(74 105) rotate(89)"/><use href="#c" transform="translate(298 183) rotate(117)"/><use href="#b" transform="translate(29 97) rotate(130)"/><use href="#b" transform="translate(-42 16) rotate(31)"/><use href="#b" transform="translate(-42 436) rotate(31)"/><use href="#b" transform="translate(378 16) rotate(31)"/><use href="#b" transform="translate(378 436) rotate(31)"/><use href="#a" transform="translate(154 -120) rotate(163)"/><use href="#a" transform="translate(154 300) rotate(163)"/><use href="#a" transform="translate(276 -12) rotate(286)"/><use href="#a" transform="translate(276 408) rotate(286)"/><use href="#b" transform="translate(268 36) rotate(58)"/><use href="#b" transform="translate(268 456) rotate(58)"/><use href="#b" transform="translate(80 339) rotate(59)"/><use href="#a" transform="translate(105 188) rotate(309)"/><use href="#a" transform="translate(525 188) rotate(309)"/><use href="#a" transform="translate(69 89) rotate(75)"/><use href="#b" transform="translate(302 33) rotate(266)"/><use href="#b" transform="translate(302 453) rotate(266)"/><use href="#a" transform="translate(48 -52) rotate(189)"/><use href="#a" transform="translate(48 368) rotate(189)"/><use href="#a" transform="translate(468 -52) rotate(189)"/><use href="#a" transform="translate(468 368) rotate(189)"/><use href="#c" transform="translate(-24 44) rotate(106)"/><use href="#c" transform="translate(396 44) rotate(106)"/><use href="#b" transform="translate(253 327) rotate(113)"/><use href="#a" transform="translate(14 80) rotate(43)"/><use href="#a" transform="translate(14 500) rotate(43)"/><use href="#b" transform="translate(347 129) rotate(288)"/><use href="#a" transform="translate(213 176) rotate(6)"/><use href="#b" transform="translate(260 212) rotate(189)"/><use href="#c" transform="translate(194 180) rotate(88)"/><use href="#b" transform="translate(325 378) rotate(33)"/><use href="#b" transform="translate(205 262) rotate(264)"/><use href="#c" transform="translate(64 -7) rotate(107)"/><use href="#c" transform="translate(64 413) rotate(107)"/><use href="#b" transform="translate(236 337) rotate(323)"/><use href="#a" transform="translate(-13 53) rotate(151)"/><use href="#a" transform="translate(407 53) rotate(151)"/><use href="#a" transform="translate(373 -42) rotate(197)"/><use href="#a" transform="translate(373 378) rotate(197)"/><use href="#b" transform="translate(157 111) rotate(179)"/><use href="#c" transform="translate(234 254) rotate(47)"/><use href="#b" transform="translate(150 153) rotate(107)"/><use href="#c" transform="translate(364 319) rotate(353)"/><use href="#a" transform="translate(-40 -54) rotate(173)"/><use href="#a" transform="translate(-40 366) rotate(173)"/><use href="#a" transform="translate(380 -54) rotate(173)"/><use href="#a" transform="translate(380 366) rotate(173)"/><use href="#b" transform="translate(192 202) rotate(151)"/><use href="#c" transform="translate(313 146) rotate(35)"/><use href="#b" transform="translate(248 190) rotate(61)"/><use href="#b" transform="translate(302 -51) rotate(111)"/><use href="#b" transform="translate(302 369) rotate(111)"/><use href="#b" transform="translate(154 91) rotate(69)"/><use href="#b" transform="translate(250 248) rotate(105)"/><use href="#b" transform="translate(112 220) rotate(288)"/><use href="#a" transform="translate(15 -1) rotate(11)"/><use href="#a" transform="translate(15 419) rotate(11)"/><use href="#a" transform="translate(435 -1) rotate(11)"/><use href="#a" transform="translate(435 419) rotate(11)"/><use href="#a" transform="translate(41 197) rotate(297)"/><use href="#a" transform="translate(461 197) rotate(297)"/><use href="#b" transform="translate(391 75) rotate(270)"/><use href="#c" transform="translate(366 297) rotate(268)"/><use href="#b" transform="translate(402 137) rotate(242)"/><use href="#a" transform="translate(110 197) rotate(108)"/><use href="#a" transform="translate(314 131) rotate(291)"/><use href="#a" transform="translate(155 368) rotate(70)"/><use href="#b" transform="translate(30 223) rotate(114)"/><use href="#c" transform="translate(22 272) rotate(218)"/><use href="#c" transform="translate(442 272) rotate(218)"/><use href="#b" transform="translate(-25 -3) rotate(76)"/><use href="#b" transform="translate(-25 417) rotate(76)"/><use href="#b" transform="translate(395 -3) rotate(76)"/><use href="#b" transform="translate(395 417) rotate(76)"/><use href="#b" transform="translate(134 217) rotate(189)"/><use href="#a" transform="translate(116 -99) rotate(172)"/><use href="#a" transform="translate(116 321) rotate(172)"/><use href="#a" transform="translate(33 368) rotate(35)"/><use href="#c" transform="translate(18 280) rotate(299)"/><use href="#c" transform="translate(438 280) rotate(299)"/><use href="#b" transform="translate(78 211) rotate(263)"/><use href="#b" transform="translate(498 211) rotate(263)"/><use href="#a" transform="translate(257 -13) rotate(70)"/><use href="#a" transform="translate(257 407) rotate(70)"/></svg>';
const leafTile = (size) => `${LEAF_GREEN} url("${svg(LEAVES)}") 50% 0 / ${size} ${size}`;

// The structural options: header, section nav, section headings, item layout, paper texture, page frame.
function structureCss(s) {
  const onPrimary = `color: var(--paper); } h1 { color: var(--paper); } header p { color: var(--paper); opacity: .9; } header p::before, header p::after { background: var(--paper); }`;
  const header = {
    plain: "",
    band: `header { background: var(--primary); padding: 34px 20px 28px; ${onPrimary}`,
    arch: `header { background: var(--primary); padding: 38px 20px 44px; border-radius: 0 0 50% 50% / 0 0 34px 34px; ${onPrimary}`,
    leaves: `header { background: ${leafTile("336px")}; padding: 38px 20px 44px; border-radius: 0 0 50% 50% / 0 0 34px 34px; ${onPrimary}`,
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
    centered: `li { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 16px 0; border-bottom: 0; } .row { display: contents; } .leader { display: none; } .item { order: 0; } .desc { order: 1; max-width: 32em; margin-top: 4px; font-style: italic; } .price { order: 2; margin-top: 6px; font-weight: 500; letter-spacing: .06em; } .row .price.mm-sizes { align-items: center; margin-left: 0; text-align: center; }`,
    board: `li { padding: 14px 0; border-bottom: 2px dashed var(--rule); } .row { align-items: center; } .item { font-size: 1.18em; } .price { font-size: 1.4em; font-weight: 800; } .leader { visibility: hidden; }`,
    badge: `.leader { visibility: hidden; } .row { align-items: center; } .price { background: var(--price); color: var(--paper); border-radius: 999px; padding: 3px 11px; font-size: .92em; } .price.mm-sizes { border-radius: 14px; padding: 6px 12px; }`,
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
  return [header, nav, section, items, texture, frame, decoCss(s.deco), skinCss(s)].filter(Boolean).join("\n  ");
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
    nav: value.nav, section: value.section, texture: value.texture, frame: value.frame, deco: value.deco, skin: value.skin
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

export { readable, LEAF_GREEN, leafTile, FONTS, normalizeStyle, toStyle, styleCss, styleMeta, readStyleMeta, contrast, luminance, mix };
