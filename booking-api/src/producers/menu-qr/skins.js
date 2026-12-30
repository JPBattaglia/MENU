// The website designs as menu designs (owner, Dec 30, 2026: "all the website template menus should be an option to choose
// from in the menus templates so remove the weaker ones"). A website design's menu page (website/templates/designs.js) drawn
// over the menu page's own markup, so Menu Care, translations, the allergy filter and the print formats work as with any
// other design. style.js adds skinCss(style) after its own rules; the skin's name is stored in the page with the rest of
// the style (styleMeta).
//
// Print formats (print-html.js) set their own paddings after this CSS. So shapes that must survive on paper are drawn as
// backgrounds, or as blocks with their own height; a section drawn as a board sets its padding with !important.
// Colors: --accent is the buyer's Customize color; the fixed colors are the website design's own.

// Typefaces the website designs use, from our own server (assets/fonts, all under open licenses). Latin letters only:
// other scripts use the phone's own fonts, listed after each one.
const WEB_FONTS = {
  playfair: ["Playfair Display", "playfair-display", [800], '"Iowan Old Style", Georgia, serif'],
  lora: ["Lora", "lora", [400, 600], 'Georgia, serif'],
  dmserif: ["DM Serif Display", "dm-serif-display", [400], 'Georgia, serif'],
  inter: ["Inter", "inter", [400, 700], 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'],
  fredoka: ["Fredoka", "fredoka", [700], '"SF Pro Rounded", "Arial Rounded MT Bold", sans-serif'],
  nunito: ["Nunito", "nunito", [400, 700], '"SF Pro Rounded", "Avenir Next", sans-serif'],
  montserrat: ["Montserrat", "montserrat", [800], '"Avenir Next", "Segoe UI", sans-serif'],
  merriweather: ["Merriweather", "merriweather", [400, 700], 'Georgia, serif'],
  tiltneon: ["Tilt Neon", "tilt-neon", [400], '"SF Pro Rounded", "Avenir Next", sans-serif'],
  rubik: ["Rubik", "rubik", [400, 700], '"Avenir Next", "Segoe UI", sans-serif'],
  poppins: ["Poppins", "poppins", [400, 700], '"Avenir Next", "Segoe UI", sans-serif'],
  caveat: ["Caveat", "caveat", [700], '"Bradley Hand", "Segoe Print", cursive'],
  italiana: ["Italiana", "italiana", [400], 'Didot, "Bodoni 72", Georgia, serif'],
  manrope: ["Manrope", "manrope", [400, 700], '"Avenir Next", "Segoe UI", sans-serif'],
  alfaslab: ["Alfa Slab One", "alfa-slab-one", [400], 'Rockwell, "Roboto Slab", Georgia, serif'],
  sourcesans: ["Source Sans 3", "source-sans-3", [400, 700], '"Segoe UI", "Helvetica Neue", sans-serif'],
  bebas: ["Bebas Neue", "bebas-neue", [400], '"Avenir Next Condensed", Impact, "Arial Narrow", sans-serif'],
  mincho: ["Shippori Mincho", "shippori-mincho", [800], '"Hiragino Mincho ProN", "Yu Mincho", Georgia, serif'],
  zenkaku: ["Zen Kaku Gothic New", "zen-kaku-gothic-new", [400, 700], '"Hiragino Sans", "Yu Gothic", system-ui, sans-serif'],
  cormorant: ["Cormorant Garamond", "cormorant-garamond", [400, 700], 'Didot, "Hoefler Text", Georgia, serif'],
  jost: ["Jost", "jost", [400, 500], 'Futura, "Avenir Next", sans-serif']
};
const FONT_URL = "https://menu-made.com/assets/fonts/";
const RANGES = {
  latin: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
};
const webFontStacks = Object.fromEntries(Object.entries(WEB_FONTS).map(([key, [family, , , fallback]]) => [key, `"${family}", ${fallback}`]));
// The @font-face rules for the web fonts among these font keys ("" when there are none).
function fontFaces(keys) {
  return [...new Set(keys)].filter((k) => WEB_FONTS[k]).flatMap((k) => {
    const [family, file, weights] = WEB_FONTS[k];
    return weights.flatMap((w) => Object.entries(RANGES).filter(([sub]) => !(k === "italiana" && sub !== "latin")).map(([sub, range]) =>
      `@font-face { font-family: "${family}"; font-weight: ${w}; font-display: swap; src: url(${FONT_URL}${file}-${w}-${sub}.woff2) format("woff2"); unicode-range: ${range}; }`));
  }).join("\n  ");
}

const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => toHex(channels(a).map((v, k) => v + (channels(b)[k] - v) * t));
const light = (h) => { const [r, g, b] = channels(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
// Black or white text on a color, whichever reads better.
const inkOn = (h) => (light(h) > 0.183 ? "#111111" : "#ffffff");
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Moves a color toward black or white, whichever gets further from the backdrop, until it reads on it.
const readable = (color, backdrop, min) => {
  let c = color;
  const to = ratio("#000000", backdrop) >= ratio("#ffffff", backdrop) ? "#000000" : "#ffffff";
  for (let i = 0; i < 24 && ratio(c, backdrop) < min; i++) c = mix(c, to, 0.12);
  return c;
};
const svg = (markup) => `data:image/svg+xml,${encodeURIComponent(markup)}`;
// A wavy lower edge in the paper color: the first layer of the header's background, so it sits on the header's edge in every
// format, with an empty block (WAVE_ROOM) keeping the name clear of it.
const wave = (paper) => `url("${svg(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="36" viewBox="0 0 240 36"><path d="M0 18Q60-6 120 18T240 18V37H0Z" fill="${paper}"/></svg>`)}") 50% 100% / 240px 36px repeat-x`;
const WAVE_ROOM = `header { padding-bottom: 0; } header::after { content: ""; display: block; flex: none; height: 52px; }`;
// Section headings keep their own size on paper too (the print formats set one size for every design).
const headSize = (em) => `main .menu-section h2 { font-size: ${em}em !important; }`;
const printName = (page, small) => `.leaf > header h1, .sheet > header h1 { font-size: ${page}px !important; } .cover header h1, .face header h1 { font-size: ${small}px !important; }`;

// header: the color behind the logo and name, for the logo's backdrop (design.js) and the TV screen's band.
const SKINS = {
  // Trattoria: deep red banner, Playfair name, dotted price lines.
  trattoria: { header: (s) => mix(s.accent, "#000000", 0.35), css: (s) => {
    const a = mix(s.accent, "#ffffff", 0.12), d1 = mix(s.accent, "#000000", 0.15), d2 = mix(s.accent, "#000000", 0.55);
    return `header { background: radial-gradient(circle at 18% 15%, ${a}, transparent 55%), linear-gradient(160deg, ${d1}, ${d2}); padding: 58px 20px 54px; }
  h1 { color: #fff; font-size: clamp(42px, 12vw, 74px); line-height: 1.05; font-weight: 800; }
  h1::before { content: ""; display: block; width: 96px; height: 2px; margin: 0 auto 18px; background: #fff; opacity: .6; } h1.name-hidden::before { display: none; }
  header p { color: #fff; opacity: 1; } header p::before, header p::after { background: #f3e9da; opacity: .5; }
  .jump { background: #2b211b; border-bottom: 0; padding: 0 14px; } .jump a { color: #f3e9da; font-weight: 600; } .jump a:hover, .jump a:focus-visible { border-bottom-color: #f3e9da; }
  ${headSize(1.55)} h2 { font-weight: 800; border-bottom: 1px solid color-mix(in srgb, var(--ink) 22%, transparent); padding-bottom: 8px; }
  li { border-bottom: 0; padding: 9px 0; } .item { font-weight: 600; } .leader { border-bottom: 2px dotted color-mix(in srgb, var(--ink) 38%, transparent); } .price { font-weight: 600; }`;
  } },
  // Bistro: a deep color banner with rings and a big serif name (the website's split hero), a tinted page, dishes as cards.
  bistro: { header: (s) => s.accent, css: (s) => {
    const c = s.accent, on = inkOn(c), end = on === "#ffffff" ? mix(c, "#000000", 0.42) : mix(c, "#ffffff", 0.3);
    const page = mix(c, "#ffffff", 0.91);
    return `body { background: ${page}; }
  header { background: radial-gradient(circle at 100% 0, transparent 92px, ${on}66 93px 95px, transparent 96px), radial-gradient(circle at 100% 0, ${on}14 0 150px, transparent 151px), radial-gradient(circle at 100% 0, transparent 184px, ${on}38 185px 187px, transparent 188px), radial-gradient(circle at 0 100%, transparent 58px, ${on}66 59px 61px, transparent 62px), radial-gradient(circle at 0 100%, ${on}14 0 108px, transparent 109px), linear-gradient(135deg, ${c}, ${end}); padding: 66px 26px 58px; border-bottom: 6px solid ${mix(c, "#000000", 0.55)}; }
  h1 { font-size: clamp(50px, 15vw, 88px); line-height: 1; font-weight: 400; color: ${on}; }
  h1::after { content: ""; display: block; width: 72px; height: 4px; border-radius: 4px; margin: 18px auto 0; background: ${on}; } h1.name-hidden::after { display: none; }
  header p { color: ${on}; opacity: 1; font-weight: 700; letter-spacing: .16em; margin-top: 16px; } header p::before, header p::after { display: none; }
  .jump { background: #fff; border-bottom: 1px solid ${mix(c, "#ffffff", 0.75)}; } .jump a { background: ${c}; border: 0; color: ${on}; font-weight: 700; }
  ${headSize(1.75)} h2 { font-weight: 400; color: var(--ink); } h2::after { content: ""; display: block; width: 46px; height: 4px; border-radius: 4px; margin: 6px 0 4px; background: var(--accent); }
  li, li:last-child { background: #fff; border: 0; border-left: 5px solid var(--accent); border-radius: 14px; padding: 15px 16px; box-shadow: 0 3px 10px ${mix(c, "#000000", 0.4)}24; }
  .item { font-weight: 700; } .price { font-weight: 700; } .sold-tag { color: ${on}; }
  .allergen-chart .chart-sec th { color: var(--ink); }`;
  } },
  // Night Market: black, a glow in the corner, poster type, numbered dishes.
  night: { header: (s) => s.paper, css: (s) => `header { background: radial-gradient(circle at 88% 0, color-mix(in srgb, var(--accent) 48%, transparent), transparent 58%), var(--paper); padding: 56px 20px 34px; text-align: left; border-bottom: 1px solid #ffffff2e; }
  header img { margin: 0 0 16px; } h1 { font-size: clamp(76px, 23vw, 150px); line-height: .86; font-weight: 400; color: var(--ink); text-transform: uppercase; letter-spacing: .01em; }
  header p { font-weight: 700; color: ${readable(s.accent, s.paper, 4.5)}; } header p::before, header p::after { display: none; }
  .outside .cover header { align-items: flex-start; }
  .jump { padding: 2px 14px; border-bottom: 1px solid #ffffff2e; } .jump a { font-size: 21px; font-weight: 400; letter-spacing: .06em; color: var(--ink); padding: 9px 9px 6px; }
  .menu-section + .menu-section h2 { border-top: 1px solid #ffffff33; padding-top: 20px; } h2 { line-height: 1; font-weight: 400; letter-spacing: .03em; } ${headSize(2.5)} ${printName(64, 58)}
  ul { counter-reset: dish; } li { counter-increment: dish; border-bottom: 1px dashed #ffffff33; } .item::before { content: counter(dish, decimal-leading-zero) "\\00a0\\00a0"; color: #8f8f98; font-weight: 400; } .leader { visibility: hidden; }` },
  // Café Pop: pink band with a wavy edge, sticker boards with tilted labels.
  pop: { header: () => "#ffe1ec", css: (s) => `header { background: ${wave(s.paper)}, #ffe1ec; padding: 44px 20px 0; } ${WAVE_ROOM}
  h1 { font-size: clamp(46px, 14vw, 84px); line-height: 1; color: var(--ink); } header p { color: ${readable(s.accent, "#ffe1ec", 4.5)}; font-weight: 700; } header p::before, header p::after { height: 3px; border-radius: 3px; width: 18px; }
  .jump { background: color-mix(in srgb, var(--paper) 94%, transparent); border-bottom: 0; padding: 10px 16px 14px; } .jump a { background: #fff; border: 0; border-radius: 14px; color: var(--ink); box-shadow: 0 3px 0 #2b214026; }
  .menu-section { margin: 34px 0 0 !important; padding: 0 20px 10px !important; background: #fff; border: 3px solid var(--ink); border-radius: 28px; box-shadow: 0 6px 0 #2b214026; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  h2 { display: table; margin: -16px 0 6px -6px !important; padding: 3px 14px !important; border: 0; border-radius: 12px; background: #ffe08a; color: var(--ink); font-size: 25px; font-weight: 700; transform: rotate(-2deg); }
  .menu-section:nth-child(3n+2) h2 { background: #bfe3ff; } .menu-section:nth-child(3n) h2 { background: #c9f0be; }
  li { border-bottom: 2px dotted #2b214040; } .leader { visibility: hidden; }` },
  // Coastal: navy over sand, a wave under the name, small capital headings, ledger lines.
  coastal: { header: (s) => mix(s.accent, "#0b1a2b", 0.55), css: (s) => {
    const navy = mix(s.accent, "#0b1a2b", 0.7);
    return `header { background: ${wave(s.paper)}, linear-gradient(180deg, ${navy}, ${mix(s.accent, "#0b1a2b", 0.28)}); padding: 50px 20px 0; } ${WAVE_ROOM}
  h1 { font-size: clamp(38px, 11vw, 68px); line-height: 1.05; font-weight: 800; color: #fff; letter-spacing: -.01em; } header p { color: #fff; opacity: 1; } header p::before, header p::after { background: #dbe7f2; opacity: .6; }
  .jump { background: ${navy}; border-bottom: 0; padding: 0 14px; } .jump a { color: #eef3f8; font-size: 12.5px; letter-spacing: .13em; } .jump a:hover, .jump a:focus-visible { border-bottom-color: #fff; }
  h2 { border-top: 3px solid ${navy}; border-bottom: 0; padding: 14px 0 0 !important; margin-bottom: 4px; font-weight: 800; letter-spacing: .17em; color: ${readable(s.accent, s.paper, 4.5)}; }
  ${headSize(0.94)} li { border-bottom: 1px solid color-mix(in srgb, var(--ink) 16%, transparent); padding: 13px 0; } li:last-child { border-bottom: 0; } .leader { visibility: hidden; } .desc { font-size: 14.5px; line-height: 1.6; }`;
  } },
  // Neon: a glowing sign, neon-edged boards, ice-blue prices.
  neon: { header: (s) => s.paper, css: (s) => {
    const g = s.accent, halo = (c, k) => `0 0 ${4 * k}px ${c}, 0 0 ${12 * k}px ${c}, 0 0 ${26 * k}px ${c}99`;
    return `body { background-image: linear-gradient(#ffffff09 1px, transparent 1px), linear-gradient(90deg, #ffffff09 1px, transparent 1px); background-size: 64px 32px; }
  header { background: transparent; padding: 50px 20px 34px; } h1 { display: inline-block; max-width: 100%; padding: 20px 28px 22px; border: 3px solid ${g}; border-radius: 30px; box-shadow: ${halo(g, 0.8)}, inset ${halo(g, 0.45)}; font-size: clamp(38px, 11.5vw, 76px); line-height: 1.04; font-weight: 400; color: #fff; text-shadow: ${halo(g, 0.8)}; }
  header p { margin-top: 24px; color: var(--price); text-shadow: 0 0 8px var(--price); } header p::before, header p::after { background: var(--price); box-shadow: 0 0 8px var(--price); }
  .jump { border-bottom-color: #ffffff24; } .jump a { border: 0; color: #f4f1f7; font-weight: 400; font-size: 16px; padding: 7px 12px; }
  .menu-section { margin: 38px 0 0 !important; padding: 0 20px 8px !important; background: #16141c; border: 2px solid ${g}aa; border-radius: 20px; box-shadow: 0 0 22px ${g}33; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  h2 { display: table; margin: -17px 0 4px -4px !important; padding: 5px 16px !important; border: 2px solid ${g}; border-radius: 999px; background: var(--paper); color: #fff; font-size: 20px; font-weight: 400; text-shadow: 0 0 8px ${g}; }
  li { border-bottom: 1px dashed #ffffff33; } .leader { visibility: hidden; }`;
  } },
  // Fresh: a rounded tinted panel, pill headings, soft cards with the price in a white pill.
  fresh: { header: (s) => mix(s.accent, "#ffffff", 0.86), css: (s) => {
    const c = s.accent, tint = mix(c, "#ffffff", 0.86), soft = mix(c, "#ffffff", 0.93);
    return `header { margin: 14px 14px 0; border-radius: 30px; background: radial-gradient(circle at 100% 100%, ${mix(c, "#ffffff", 0.72)} 0 104px, transparent 105px), radial-gradient(circle at 0 0, ${mix(c, "#ffffff", 0.78)} 0 58px, transparent 59px), ${tint}; padding: 54px 24px 48px; }
  h1 { font-size: clamp(38px, 11vw, 68px); line-height: 1.05; font-weight: 700; color: var(--ink); letter-spacing: -.02em; } header p { font-weight: 700; color: ${readable(c, tint, 4.5)}; } header p::before, header p::after { height: 3px; border-radius: 3px; width: 18px; }
  .jump { border-bottom: 0; } .jump a { border: 0; background: ${tint}; color: var(--ink); }
  .tags abbr { color: var(--ink); } .menu-section .desc { color: ${mix(s.text, s.paper, 0.22)}; }
  h2 { border: 0; display: table; padding: 7px 18px !important; border-radius: 999px; background: ${c}; color: ${inkOn(c)}; font-size: 17px; font-weight: 700; letter-spacing: 0; }
  li, li:last-child { background: ${soft}; border: 0; border-radius: 20px; padding: 15px 18px; } .price { background: #fff; border-radius: 999px; padding: 2px 11px; font-size: .94em; } .price.mm-sizes { border-radius: 14px; padding: 6px 12px; }`;
  } },
  // Noren: rice paper and ink, a brushed ring behind the name, a wave pattern in vermilion, brush strokes under headings.
  noren: { header: (s) => s.paper, css: (s) => {
    const ring = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" stroke-linecap="round"><path d="M58 28C100 4 158 22 178 66c20 46 0 98-46 116C84 200 30 176 18 126 8 84 24 48 52 32" stroke="${s.accent}" stroke-width="9" opacity=".2"/><path d="M62 24c42-20 96-2 116 40 22 48 2 102-46 120-50 18-104-8-116-58-8-40 6-74 32-92" stroke="${s.accent}" stroke-width="3" opacity=".22"/></svg>`);
    const waves = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24" fill="none" stroke="${s.accent}" stroke-width="2.4"><g id="w"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="13"/><circle cx="24" cy="24" r="5"/></g><path d="M0 3a21 21 0 0 1 3 21M48 3a21 21 0 0 0-3 21" opacity="0"/></svg>`);
    return `body { background-image: radial-gradient(#0000000d 1px, transparent 1.2px); background-size: 7px 7px; }
  header { border-top: 6px solid var(--ink); border-bottom: 1px solid #1c1b1f33; background: url("${waves}") 50% 100% / 48px 24px repeat-x, url("${ring}") 50% 18px / auto calc(100% - 62px) no-repeat; padding: 66px 20px 0; }
  h1 { font-size: clamp(38px, 11vw, 64px); line-height: 1.12; font-weight: 800; color: var(--ink); letter-spacing: .03em; } header p { font-weight: 700; color: ${readable(s.accent, s.paper, 4.5)}; }
  header::after { content: ""; display: block; flex: none; height: 76px; }
  .leaf > header, .sheet > header { padding-top: 34px !important; background-position: 50% 100%, 50% 6px; background-size: 48px 24px, auto calc(100% - 38px); } .leaf > header::after, .sheet > header::after { height: 44px; } .cover header { background-position: 50% 100%, 50% 46%; background-size: 48px 24px, auto 250px; } .face header::after { height: 26px; } .face header { background-image: url("${waves}"); background-position: 50% 100%; background-size: 48px 24px; }
  .jump { border-bottom: 1px solid #1c1b1f33; } .jump a { color: var(--ink); font-size: 15px; letter-spacing: .1em; } .jump a:hover, .jump a:focus-visible { border-bottom-color: var(--accent); }
  h2 { border: 0; padding: 0; font-size: 27px; font-weight: 800; color: var(--ink); letter-spacing: .06em; } h2::after { content: ""; display: block; width: 92px; height: 8px; margin-top: 6px; background: var(--accent); border-radius: 60% 40% 55% 45% / 70% 50% 60% 40%; transform: skewX(-12deg); }
  li { border-bottom: 1px solid #1c1b1f1f; } .leader { border-bottom: 2px dotted #1c1b1f55; }`;
  } },
  // Farmhouse: kraft paper, a hand-written name, the menu on wood-framed chalkboards.
  farmhouse: { header: (s) => s.paper, css: (s) => `body { background-image: repeating-linear-gradient(45deg, #00000008 0 2px, transparent 2px 7px); }
  header { background: transparent; padding: 40px 20px 14px; } h1 { font-size: clamp(62px, 18vw, 104px); line-height: .92; font-weight: 700; color: var(--ink); } header p { color: ${readable(s.accent, s.paper, 4.5)}; font-weight: 700; }
  .jump { border-top: 2px dashed #33261a66; border-bottom: 2px dashed #33261a66; padding: 4px 14px; } .jump a { border: 0; font-size: 24px; line-height: 1.1; color: var(--ink); padding: 6px 10px; }
  .menu-section { margin: 26px 0 0 !important; padding: 16px 20px 10px !important; background: #2f3a33; border: 11px solid #7a5534; border-radius: 6px; box-shadow: inset 0 0 44px #0006, 0 8px 18px #0003; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  h2 { border: 0; padding: 0; margin-bottom: 2px; color: #ffe9a8; line-height: 1; font-weight: 700; letter-spacing: 0; }
  ${headSize(2.2)} ${printName(56, 52)}
  .menu-section .item { color: #f6f2e6; } .menu-section .price { color: #ffe9a8; } .menu-section .desc { color: #dcd7c8; } .menu-section li { border-bottom: 0; padding: 8px 0; } .menu-section .leader { border-bottom: 2px dotted #f6f2e666; } .menu-section .tags abbr { color: #ffe9a8; border-color: #ffe9a8aa; }` },
  // Lounge: plum and brass, the name in an arch, centred headings, small spaced capitals.
  lounge: { header: (s) => mix(s.paper, "#ffffff", 0.06), css: (s) => {
    const b = s.accent, panel = mix(s.paper, "#ffffff", 0.05), arch = "border: 1px solid " + b + "99; outline: 1px solid " + b + "55; outline-offset: 7px;";
    return `header { width: min(430px, calc(100% - 64px)); margin: 32px auto 26px; padding: 104px 26px 58px; border-radius: 999px 999px 18px 18px; ${arch} background: radial-gradient(ellipse at 50% 18%, ${mix(b, s.paper, 0.45)}, ${panel} 66%); }
  .leaf > header, .sheet > header { width: auto; margin: 0.32in 0.5in 0.1in; border-radius: 0; } .cover header, .face header { width: 100%; outline: 0; border: 0; }
  h1 { font-size: clamp(42px, 12vw, 70px); line-height: 1.02; font-weight: 400; color: var(--ink); letter-spacing: .04em; } header p { font-weight: 700; color: ${readable(b, panel, 4.5)}; }
  .jump { border-top: 1px solid ${b}44; border-bottom: 1px solid ${b}44; } .jump a { color: var(--muted); font-family: var(--body-font); font-weight: 700; letter-spacing: .2em; font-size: 12px; } .jump a:hover, .jump a:focus-visible { color: var(--accent); }
  ${headSize(1.95)} h2 { border: 0; padding: 0; font-weight: 400; letter-spacing: .06em; } h2::after { content: ""; display: block; width: 60px; height: 1px; margin: 10px auto 0; background: ${b}; }
  li { border-bottom: 1px solid #efe5d624; } .item { font-size: .88em; letter-spacing: .13em; } .price { font-weight: 400; } .desc { font-style: italic; } .leader { visibility: hidden; }`;
  } },
  // Taproom: bottle green and brass, the name in a crest, tap boards with brass bars.
  taproom: { header: (s) => s.paper, css: (s) => {
    const b = s.accent, panel = mix(s.paper, "#ffffff", 0.07);
    return `header { background: radial-gradient(ellipse at 50% 0, ${mix(s.paper, "#ffffff", 0.14)}, var(--paper) 72%); padding: 44px 22px 34px; border-bottom: 3px double ${b}88; }
  h1 { display: inline-block; max-width: 100%; padding: 20px 26px 22px; border: 3px solid ${b}; outline: 1px solid ${b}; outline-offset: 5px; border-radius: 22px; font-size: clamp(36px, 10.5vw, 66px); line-height: 1.06; font-weight: 400; color: var(--ink); text-shadow: 0 3px 0 #0006; }
  header p { margin-top: 24px; font-weight: 700; color: ${readable(b, mix(s.paper, "#ffffff", 0.14), 4.5)}; }
  .jump { border-bottom: 1px solid ${b}44; } .jump a { font-family: var(--body-font); font-weight: 700; color: var(--ink); font-size: 13.5px; letter-spacing: .13em; }
  .menu-section { margin: 26px 0 0 !important; padding: 0 0 8px !important; background: ${panel}; border: 2px solid ${b}66; border-radius: 14px; overflow: hidden; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  h2 { margin: 0 0 4px !important; padding: 11px 18px 10px !important; border: 0; background: ${b}; color: ${inkOn(b)}; font-size: 22px; font-weight: 400; letter-spacing: 0; }
  .menu-section ul { padding: 0 18px; } .menu-section .desc { color: ${mix(s.text, s.paper, 0.22)}; } li { border-bottom: 1px solid #f3ead62e; } .leader { visibility: hidden; } .price { font-size: 1.06em; }`;
  } },
  // Fine Dining: ivory, thin rules, a light Garamond, centred courses.
  fine: { header: (s) => s.paper, css: (s) => `header { background: var(--paper); padding: 84px 20px 62px; border-bottom: 1px solid #1d1b1926; } h1 { font-size: clamp(46px, 13vw, 88px); line-height: 1; font-weight: 400; color: var(--ink); letter-spacing: .01em; }
  header p { margin-top: 18px; font-family: var(--head-font); font-size: 12px; font-weight: 500; letter-spacing: .4em; } header p::before, header p::after { display: none; }
  .jump a { font-weight: 500; font-style: normal; font-size: 12px; letter-spacing: .2em; text-transform: uppercase; }
  .menu-section { padding-top: 46px; } ${headSize(0.84)} ${printName(48, 42)} h2 { border: 0; font-weight: 500; letter-spacing: .4em; color: ${readable(s.accent, s.paper, 4.5)}; } h2::after { content: ""; display: block; width: 40px; height: 1px; margin: 16px auto 0; background: var(--accent); }
  .item { font-size: 1.36em; line-height: 1.2; } .desc { font-size: 1.08em; font-style: italic; } .price { font-family: var(--head-font); font-weight: 400; font-size: .95em; color: var(--ink); }` }
};
const SKIN_KEYS = Object.keys(SKINS);
// Every skin: diet marks wrap beside a long dish name instead of squeezing it, and "Sold out" stays readable on any color.
const shared = (s) => `.tags { flex: 0 1 auto; flex-wrap: wrap; } .sold-tag { color: ${ratio("#000000", s.accent) >= ratio("#ffffff", s.accent) ? "#000000" : "#ffffff"}; }`;
const skinCss = (s) => (SKINS[s?.skin] ? `/* Website design: ${s.skin} (skins.js) */\n  ${shared(s)} ${SKINS[s.skin].css(s)}` : "");
const skinHeader = (s) => (SKINS[s?.skin] ? SKINS[s.skin].header(s) : null);

export { SKIN_KEYS, WEB_FONTS, fontFaces, skinCss, skinHeader, webFontStacks };
