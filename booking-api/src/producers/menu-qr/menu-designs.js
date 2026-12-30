// The menu generator's designs (owner, Nov 7, 2026: "the same multiple template option" as the site generator). The free
// preview shows the buyer's menu in each design; "Generate menu" goes to the next one and "Make it live" orders the one
// on screen. The first design is the buyer's own printed menu (colors and type the reader saw, style.js); the rest
// are fixed themes over the same phone page, so every design passes the same checks and Menu Care keeps it (the
// theme is stored in the page, styleMeta).
//
// Each design is a raw style in the reader's vocabulary (style.js normalizeStyle), plus structure (style.js
// structureCss): header, nav (all centred), section headings, item layout, paper texture, page frame. Owner, Nov 7:
// "all the menus look too similar", so each design differs in structure, type and color, not color alone.
// The buyer's Customize color changes only the highlights (accent); headers and headings keep the design's colors.

// Owner, Dec 30, 2026: every website design is a menu design too ("remove the weaker ones and see if you can keep the menus
// templates at 12 or 15"). Fifteen: the buyer's own menu, the twelve website designs (skin: their look, skins.js), and the
// two earlier menu designs that no website design repeats. The rest are RETIRED_DESIGNS.
const MENU_DESIGNS = [
  // The buyer's own printed menu. First again since Dec 16, 2026 (owner: "Make the Original template the first one that
  // gets generated"), and named "Original" the same day ("each template has a name except the 12th one just says Your
  // printed menu"). It was last from Nov 10, 2026 ("the first menu template needs to be the Classic not the plain Your
  // printed menu"). When the reader saw no style in the photo, this design is the standard plain page.
  { key: "yours", label: "Original", blurb: "The colors and type of your own printed menu" },
  { key: "trattoria", label: "Trattoria", blurb: "Deep red banner, classic serif, dotted price lines",
    style: { paper: "#fbf6ee", text: "#2b211b", heading: "#8c2f1b", accent: "#8c2f1b", item: "#2b211b", price: "#2b211b", title_font: "playfair", heading_font: "playfair", body_font: "lora", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "trattoria" } },
  { key: "taproom", label: "Taproom", blurb: "Bottle green and brass, a crest, tap-board sections",
    style: { paper: "#1c3a2f", text: "#f3ead6", heading: "#f3ead6", accent: "#d8b33c", item: "#f8f1e0", price: "#e6c45a", title_font: "alfaslab", heading_font: "alfaslab", body_font: "sourcesans", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "taproom" } },
  { key: "pop", label: "Café Pop", blurb: "Pink wavy header, sticker boards, tilted labels",
    style: { paper: "#fff7e8", text: "#2b2140", heading: "#2b2140", accent: "#d81b60", item: "#2b2140", price: "#c2185b", title_font: "fredoka", heading_font: "fredoka", body_font: "nunito", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "pills", section: "rule", skin: "pop" } },
  { key: "sitebistro", label: "Bistro", blurb: "Teal banner with rings, big serif name, dishes as cards",
    style: { paper: "#e9f2f1", text: "#15181d", heading: "#0f766e", accent: "#0f766e", item: "#15181d", price: "#0f766e", title_font: "dmserif", heading_font: "dmserif", body_font: "inter", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "cards", header: "plain", nav: "pills", section: "rule", skin: "bistro" } },
  { key: "coastal", label: "Coastal", blurb: "Navy and sand, a wave under the name, ledger lines",
    style: { paper: "#f4efe6", text: "#1b2633", heading: "#1f5f8b", accent: "#1f5f8b", item: "#1b2633", price: "#1b2633", title_font: "montserrat", heading_font: "montserrat", body_font: "merriweather", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "coastal" } },
  { key: "neon", label: "Neon", blurb: "A glowing sign, neon-edged boards, ice-blue prices",
    style: { paper: "#0c0b10", text: "#f4f1f7", heading: "#ffffff", accent: "#ff5cb0", item: "#ffffff", price: "#62f1ff", title_font: "tiltneon", heading_font: "tiltneon", body_font: "rubik", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "pills", section: "rule", skin: "neon" } },
  { key: "farmhouse", label: "Farmhouse", blurb: "Kraft paper, hand-lettered name, framed chalkboards",
    style: { paper: "#efe4cf", text: "#33261a", heading: "#33261a", accent: "#a0522d", item: "#33261a", price: "#7a3d1f", title_font: "caveat", heading_font: "caveat", body_font: "nunito", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "pills", section: "rule", skin: "farmhouse" } },
  { key: "fresh", label: "Fresh", blurb: "Bright and friendly, pill headings, soft rounded cards",
    style: { paper: "#ffffff", text: "#17251b", heading: "#2e7d32", accent: "#2e7d32", item: "#17251b", price: "#17251b", title_font: "poppins", heading_font: "poppins", body_font: "poppins", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "cards", header: "plain", nav: "pills", section: "rule", skin: "fresh" } },
  { key: "lounge", label: "Lounge", blurb: "Plum and brass, the name in an arch, small capitals",
    style: { paper: "#1b141d", text: "#efe5d6", heading: "#d9b878", accent: "#c9a266", item: "#f6eee1", price: "#d9b878", title_font: "italiana", heading_font: "italiana", body_font: "manrope", heading_case: "as-printed", item_case: "upper", heading_align: "center", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "lounge" } },
  { key: "sitenight", label: "Night Market", blurb: "Black, giant poster type, a golden glow, numbered dishes",
    style: { paper: "#0d0d0f", text: "#f2f2f2", heading: "#ffb000", accent: "#ffb000", item: "#ffffff", price: "#ffb000", title_font: "bebas", heading_font: "bebas", body_font: "inter", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "night" } },
  { key: "sitenoren", label: "Noren", blurb: "Rice paper and ink, a brushed ring, vermilion waves",
    style: { paper: "#f3ede2", text: "#1c1b1f", heading: "#1c1b1f", accent: "#b8342a", item: "#1c1b1f", price: "#b8342a", title_font: "mincho", heading_font: "mincho", body_font: "zenkaku", heading_case: "as-printed", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "stacked", header: "plain", nav: "tabs", section: "rule", skin: "noren" } },
  { key: "sitefine", label: "Fine Dining", blurb: "Quiet ivory, light Garamond, centred courses",
    style: { paper: "#f8f6f2", text: "#1d1b19", heading: "#8a6d3b", accent: "#8a6d3b", item: "#1d1b19", price: "#1d1b19", title_font: "cormorant", heading_font: "jost", body_font: "cormorant", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "none", item_layout: "centered", header: "plain", nav: "links", section: "rule", skin: "fine" } },
  { key: "garden", label: "Garden", blurb: "Deep green leaves, rounded cards, dotted paper",
    style: { paper: "#e5f1e2", text: "#25352a", heading: "#2f6b45", accent: "#c07a3a", item: "#25352a", price: "#2f6b45", title_font: "rounded-sans", heading_font: "rounded-sans", body_font: "rounded-sans", heading_case: "title", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "cards", header: "leaves", nav: "pills", section: "side", texture: "dots" } },
  { key: "diner", label: "Diner", blurb: "Checkered edge, red banners, price tags",
    style: { paper: "#fffaf0", text: "#222222", heading: "#c62828", accent: "#1d4e89", item: "#1d4e89", price: "#c62828", title_font: "slab", heading_font: "slab", body_font: "modern-sans", heading_case: "upper", item_case: "upper", heading_align: "center", divider: "none", item_layout: "badge", header: "ticket", nav: "bar", section: "banner" } }
];
// No longer offered, still drawn: orders, previews and menus made in one of these keep it. The website designs of the same
// name have their own keys above (sitebistro, sitenight, sitenoren, sitefine), so an old "night" never turns into the new one.
const RETIRED_DESIGNS = [
  { key: "classic", label: "Classic", blurb: "Burgundy band, ruled cream paper, framed page",
    style: { paper: "#fbf6ec", text: "#2a2420", heading: "#7a1f2b", accent: "#b8902b", item: "#2a2420", price: "#7a1f2b", title_font: "classic-serif", heading_font: "classic-serif", body_font: "classic-serif", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "line", item_layout: "stacked", header: "band", nav: "pills", section: "short", texture: "lines", frame: "line" } },
  { key: "bistro", label: "Bistro Noir", blurb: "Black and gold, framed title, big prices",
    style: { paper: "#151412", text: "#efe8da", heading: "#e2bf72", accent: "#e2bf72", item: "#fbf6ec", price: "#e2bf72", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "classic-serif", heading_case: "upper", item_case: "upper", heading_align: "center", divider: "none", item_layout: "board", header: "frame", nav: "links", section: "label" } },
  { key: "modern", label: "Modern", blurb: "Bold sans, numbered sections, two-column cards",
    style: { paper: "#ffffff", text: "#111111", heading: "#111111", accent: "#ff4f2e", item: "#111111", price: "#111111", title_font: "modern-sans", heading_font: "modern-sans", body_font: "modern-sans", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "grid", header: "split", nav: "tabs", section: "numbered" } },
  { key: "chalkboard", label: "Chalkboard", blurb: "Hand-lettered chalk on a slate board in a wooden frame",
    style: { paper: "#2b3a33", text: "#f1f3ea", heading: "#fff3b8", accent: "#bfe6dc", item: "#ffffff", price: "#fff3b8", title_font: "chalk", heading_font: "chalk", body_font: "chalk", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "dotted", item_layout: "inline", header: "plain", nav: "pills", section: "rule", texture: "chalk", frame: "chalk" } },
  { key: "fine", label: "Fine Dining", blurb: "Spaced capitals, centred dishes, quiet ivory",
    style: { paper: "#faf7f1", text: "#1b1b1b", heading: "#1b1b1b", accent: "#9a7b45", item: "#1b1b1b", price: "#5a4a2e", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "elegant-serif", heading_case: "upper", item_case: "upper", heading_align: "center", divider: "ornament", item_layout: "centered", header: "minimal", nav: "links", section: "rule", frame: "line" } },
  { key: "night", label: "Night Market", blurb: "Neon glow on navy, pill headings, grid cards",
    style: { paper: "#11162b", text: "#e9ecf5", heading: "#ffb000", accent: "#ff4f9a", item: "#ffffff", price: "#ffb000", title_font: "condensed-sans", heading_font: "condensed-sans", body_font: "modern-sans", heading_case: "upper", item_case: "upper", heading_align: "left", divider: "none", item_layout: "grid", header: "hero", nav: "tabs", section: "fill", texture: "grid" } },
  { key: "noren", label: "Noren", blurb: "Indigo curtain, red seals, prices in their own column",
    style: { paper: "#f5f1e6", text: "#22262e", heading: "#25406b", accent: "#c23b2a", item: "#22262e", price: "#b03424", title_font: "modern-sans", heading_font: "modern-sans", body_font: "modern-sans", heading_case: "title", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "slip", header: "noren", nav: "tabs", section: "seal" } },
  { key: "corner", label: "Corner Café", blurb: "Striped teal awning, script name, coral details",
    style: { paper: "#fff6ef", text: "#2d2a28", heading: "#14655f", accent: "#e0694a", item: "#2d2a28", price: "#14655f", title_font: "script", heading_font: "rounded-sans", body_font: "rounded-sans", heading_case: "title", item_case: "as-printed", heading_align: "center", divider: "none", item_layout: "stacked", header: "awning", nav: "chips", section: "bracket" } },
  { key: "gazette", label: "Gazette", blurb: "Newspaper front page, typewriter text, ruled columns",
    style: { paper: "#ecebe4", text: "#1c1c1a", heading: "#1c1c1a", accent: "#8c2f25", item: "#1c1c1a", price: "#8c2f25", title_font: "slab", heading_font: "typewriter", body_font: "typewriter", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "columns", header: "masthead", nav: "links", section: "kicker" } }
];
// Holiday Menu (owner, Nov 10, 2026): a short-run menu for Christmas or New Year's Eve, on top of whatever menu the
// business already has. The holiday generator shows only these: three per holiday, plus three that fit either
// holiday (see designsFor). Decorations (deco, snow, stars, bubbles, confetti) are in style.js.
const HOLIDAY_DESIGNS = [
  { key: "evergreen", occasion: "christmas", label: "Evergreen", blurb: "Pine green and gold, holly under the name, falling snow",
    style: { paper: "#12352a", text: "#f4efe2", heading: "#e6c36a", accent: "#e6c36a", item: "#fbf6ec", price: "#e6c36a", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "classic-serif", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "star", item_layout: "stacked", header: "plain", nav: "links", section: "rule", texture: "snow", deco: "holly" } },
  { key: "candycane", occasion: "christmas", label: "Candy Cane", blurb: "Red and white stripes, red banners, price tags",
    style: { paper: "#fffaf5", text: "#2a1d1d", heading: "#b3202a", accent: "#1f6b3a", item: "#2a1d1d", price: "#b3202a", title_font: "slab", heading_font: "slab", body_font: "rounded-sans", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "none", item_layout: "badge", header: "plain", nav: "chips", section: "banner", deco: "candycane" } },
  { key: "silentnight", occasion: "christmas", label: "Silent Night", blurb: "Midnight blue, gold stars, baubles hanging over the name",
    style: { paper: "#0f1e3d", text: "#eef1f8", heading: "#f0d48a", accent: "#f0d48a", item: "#ffffff", price: "#f0d48a", title_font: "script", heading_font: "elegant-serif", body_font: "elegant-serif", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "ornament", item_layout: "centered", header: "plain", nav: "links", section: "rule", texture: "stars", deco: "baubles" } },
  { key: "midnight", occasion: "newyear", label: "Midnight Gold", blurb: "Black and gold, fireworks over the name, big prices",
    style: { paper: "#0d0d0f", text: "#efe8da", heading: "#e2bf72", accent: "#e2bf72", item: "#fbf6ec", price: "#e2bf72", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "classic-serif", heading_case: "upper", item_case: "upper", heading_align: "center", divider: "none", item_layout: "board", header: "frame", nav: "links", section: "label", texture: "stars", deco: "fireworks" } },
  { key: "champagne", occasion: "newyear", label: "Champagne", blurb: "Ivory and champagne gold, rising bubbles, centred courses",
    style: { paper: "#faf6ee", text: "#2b2418", heading: "#8a6a2c", accent: "#b88a3a", item: "#2b2418", price: "#8a6a2c", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "elegant-serif", heading_case: "upper", item_case: "upper", heading_align: "center", divider: "star", item_layout: "centered", header: "minimal", nav: "links", section: "rule", texture: "bubbles", frame: "line" } },
  { key: "confetti", occasion: "newyear", label: "Confetti", blurb: "Deep violet, bright confetti, bold headings and cards",
    style: { paper: "#1a1240", text: "#f1eefc", heading: "#ffd166", accent: "#ef476f", item: "#ffffff", price: "#ffd166", title_font: "condensed-sans", heading_font: "condensed-sans", body_font: "modern-sans", heading_case: "upper", item_case: "as-printed", heading_align: "left", divider: "none", item_layout: "grid", header: "hero", nav: "tabs", section: "fill", texture: "confetti" } },
  // Either holiday (owner, Nov 12, 2026: "add 3 that fit either holiday and include a slight hanuka colors
  // template"). Each holiday's generator shows its own three, then these three; the other holiday's are left out.
  // Winter Lights is the one in blue, white and silver; it carries no holiday symbol, only the colors. Its header is
  // the same blue as the page (owner, Nov 12, 2026: the top "should be the same blue background or not white").
  { key: "winterlights", occasion: "either", label: "Winter Lights", blurb: "Winter blue, white and silver, snowflakes, a string of lights under the name",
    style: { paper: "#27548f", text: "#eaf0fb", heading: "#ffffff", accent: "#c9d6ea", item: "#ffffff", price: "#c9d6ea", title_font: "elegant-serif", heading_font: "modern-sans", body_font: "modern-sans", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "star", item_layout: "stacked", header: "plain", nav: "pills", section: "short", texture: "snowflakes", deco: "lights" } },
  { key: "candlelight", occasion: "either", label: "Candlelight", blurb: "Warm espresso and amber, framed title, centred courses",
    style: { paper: "#24160f", text: "#f3e6d3", heading: "#f0b45a", accent: "#f0b45a", item: "#fff6e8", price: "#f0b45a", title_font: "script", heading_font: "elegant-serif", body_font: "classic-serif", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "ornament", item_layout: "centered", header: "frame", nav: "links", section: "label", frame: "line" } },
  // Owner, Nov 12, 2026: "replace the green and white one with a silver and gold one" (was Winter Greens).
  { key: "silvergold", occasion: "either", label: "Silver and Gold", blurb: "Soft silver and warm gold, gold stars, rounded cards in a fine frame",
    style: { paper: "#e6e8ec", text: "#2b2e34", heading: "#96700f", accent: "#c9a227", item: "#2b2e34", price: "#96700f", title_font: "elegant-serif", heading_font: "elegant-serif", body_font: "rounded-sans", heading_case: "upper", item_case: "as-printed", heading_align: "center", divider: "star", item_layout: "cards", header: "minimal", nav: "pills", section: "rule", texture: "stars", frame: "line" } }
];
const OCCASIONS = { christmas: "Christmas", newyear: "New Year's Eve" };

const MENU_DESIGN_KEYS = MENU_DESIGNS.map((d) => d.key);
const menuDesignFor = (key) => MENU_DESIGNS.find((d) => d.key === key) || RETIRED_DESIGNS.find((d) => d.key === key) || HOLIDAY_DESIGNS.find((d) => d.key === key) || null;
// The generator's list: the regular designs, or for a holiday preview that holiday's three and the three that fit
// either holiday. The other holiday's designs are left out (owner, Nov 12, 2026).
function designsFor(occasion) {
  if (!OCCASIONS[occasion]) return MENU_DESIGNS;
  return [...HOLIDAY_DESIGNS.filter((d) => d.occasion === occasion), ...HOLIDAY_DESIGNS.filter((d) => d.occasion === "either")];
}

// The raw style for a design. "yours" is the reader's own (null when it saw none: the standard page).
function designStyle(key, menu) {
  const design = menuDesignFor(key) || MENU_DESIGNS[0];   // an unknown key gets the first design (Original)
  return design.style ? { ...design.style } : menu?.style || null;
}

export { MENU_DESIGNS, RETIRED_DESIGNS, HOLIDAY_DESIGNS, OCCASIONS, MENU_DESIGN_KEYS, menuDesignFor, designsFor, designStyle };
