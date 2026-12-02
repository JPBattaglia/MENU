import { bytesToBase64, sha256Hex } from "../../lib/util.js";
import { MARK_CODES, tagMenu } from "./dietary.js";
import { recordAiSpend } from "../../lib/ai-spend.js";
import { DOCX_MIME, readDocx } from "../../lib/docx.js";

// Reads an uploaded menu PDF or photo with Claude and returns the menu as clean, structured text.
var ANTHROPIC_MESSAGES_ENDPOINT = "https://api.anthropic.com/v1/messages";

var MENU_EXTRACTION_MODEL = "claude-sonnet-5-5";

var MENU_EXTRACTION_TOOL = {
  name: "record_menu",
  description: "Record every section and item on the menu exactly as printed.",
  input_schema: {
    type: "object",
    properties: {
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Section heading as printed, e.g. Starters. Use 'Menu' if the menu has no headings." },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  description: { type: "string", description: "Description as printed; empty if none." },
                  price: { type: "string", description: "Price exactly as printed, e.g. $12 or 12 / 18. Empty if none." },
                  tags: {
                    type: "array",
                    items: { type: "string", enum: MARK_CODES },
                    description: "Diet and allergen marks the menu itself gives this item: V vegetarian, VG vegan, GF gluten-free, DF dairy-free, HOT spicy; allergens MI contains milk, EG eggs, FI fish, SH shellfish, TN tree nuts, PN peanuts, WH wheat, SO soy, SE sesame, N nuts of no stated kind. Use the menu's own letters, symbols (a leaf, a chili) and allergen key, or words such as 'vegan', 'gluten-free' or 'contains: milk, eggs'. Never guess from ingredients: shrimp in a description is not an SH mark unless the menu marks it. Empty if the menu marks nothing."
                  }
                },
                required: ["name", "description", "price"]
              }
            }
          },
          required: ["name", "items"]
        }
      },
      notes: { type: "string", description: "Printed footnotes worth keeping (allergens, surcharges, hours). Empty if none." },
      style: {
        type: "object",
        description: "How the printed menu looks, so the phone version can match it. Describe what you see; use the closest option.",
        properties: {
          paper: { type: "string", description: "Background or paper colour as a hex code, e.g. #f3e6c4 for cream. #ffffff if plain white." },
          text: { type: "string", description: "Colour of the description text, hex." },
          heading: { type: "string", description: "Colour of the section headings, hex." },
          item: { type: "string", description: "Colour of the item names, hex." },
          price: { type: "string", description: "Colour of the prices, hex." },
          accent: { type: "string", description: "Colour of rules, borders or ornaments, hex. Same as heading if none." },
          title_font: { type: "string", enum: ["classic-serif", "elegant-serif", "modern-sans", "condensed-sans", "rounded-sans", "slab", "typewriter", "script"], description: "Kind of typeface used for the business name or menu title." },
          heading_font: { type: "string", enum: ["classic-serif", "elegant-serif", "modern-sans", "condensed-sans", "rounded-sans", "slab", "typewriter", "script"], description: "Kind of typeface used for section headings." },
          body_font: { type: "string", enum: ["classic-serif", "elegant-serif", "modern-sans", "condensed-sans", "rounded-sans", "slab", "typewriter"], description: "Kind of typeface used for item names and descriptions." },
          heading_case: { type: "string", enum: ["upper", "title", "as-printed"], description: "Are section headings in capitals?" },
          item_case: { type: "string", enum: ["upper", "title", "as-printed"], description: "Are item names in capitals?" },
          heading_align: { type: "string", enum: ["center", "left"] },
          divider: { type: "string", enum: ["line", "double", "dotted", "ornament", "none"], description: "What sits under or around section headings." },
          item_layout: { type: "string", enum: ["stacked", "inline"], description: "stacked: description on its own line under the name. inline: description runs on after the name." }
        }
      },
      colors: {
        type: "array",
        items: { type: "string" },
        description: "Up to 3 colours the menu's design uses for its text, headings and accents, as hex codes like #a8322d, the most prominent first. Not the paper or background colour. Empty if the menu is black and white."
      },
      unreadable: { type: "string", description: "Describe any part you could not read with confidence. Empty if everything was legible." }
    },
    required: ["sections", "notes", "unreadable"]
  }
};

function formatExtractedMenu(menu) {
  const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const lines = [];
  let itemCount = 0;
  for (const section of (menu.sections || []).slice(0, 60)) {
    const items = (section.items || []).slice(0, 200).filter((item) => clean(item?.name, 200));
    if (!items.length) continue;
    lines.push(clean(section.name, 120).toUpperCase() || "MENU");
    for (const item of items) {
      const price = clean(item.price, 80);
      lines.push(price ? `${clean(item.name, 200)} — ${price}` : clean(item.name, 200));
      const description = clean(item.description, 600);
      if (description) lines.push(`  ${description}`);
      itemCount++;
    }
    lines.push("");
  }
  const notes = clean(menu.notes, 1000);
  if (notes) lines.push(notes);
  return { text: lines.join("\n").trim(), itemCount };
}

// Reading cache (owner, Nov 19, 2026: paid Claude reads were using up the Anthropic credit). The same file or text read
// with the same model gives the same menu, so a successful read is kept for 30 days in the R2 bucket (ASSETS, under
// ai-read-cache/) and reused: a free preview that then becomes a paid order, a prospect demo made again, and every
// self-test re-reading its sample menu cost one read, not one each. Without the bucket (tests) nothing is cached.
const READ_CACHE_DAYS = 30;
const READ_CACHE_PREFIX = "ai-read-cache/v1/";

async function readCacheKey(contentBlock, model) {
  return `${READ_CACHE_PREFIX}${await sha256Hex(`${model}\n${JSON.stringify(contentBlock)}`)}.json`;
}

async function readMenuWithClaude(contentBlock, env) {
  const model = env.MENU_EXTRACTION_MODEL || MENU_EXTRACTION_MODEL;
  const bucket = env.DISABLE_AI_READ_CACHE ? null : env.ASSETS;
  const key = bucket?.get ? await readCacheKey(contentBlock, model).catch(() => null) : null;
  if (key) {
    const hit = await bucket.get(key).catch(() => null);
    const fresh = hit && Date.now() - new Date(hit.uploaded).getTime() < READ_CACHE_DAYS * 86400000;
    const saved = fresh ? await hit.json().catch(() => null) : null;
    if (saved?.menu && saved?.text) return { ...saved, extraction: { ...saved.extraction, cached: true, input_tokens: 0, output_tokens: 0 } };
  }
  const result = await readMenuWithClaudeUncached(contentBlock, env, model);
  if (key && bucket.put) await bucket.put(key, JSON.stringify(result), { httpMetadata: { contentType: "application/json" } }).catch(() => null);
  return result;
}

async function readMenuWithClaudeUncached(contentBlock, env, model) {
  const response = await fetch(ANTHROPIC_MESSAGES_ENDPOINT, {
    method: "POST",
    headers: {
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model,
      max_tokens: 16000,
      tools: [MENU_EXTRACTION_TOOL],
      // Forced tool_choice is not supported by every model; the instruction below requires the tool instead.
      tool_choice: { type: "auto" },
      messages: [{
        role: "user",
        content: [
          contentBlock,
          { type: "text", text: "This is a restaurant or food business menu. Respond only by calling the record_menu tool once, with the whole menu. Read every page: a menu often runs over several pages, and a section can continue on the next page without repeating its heading, so keep those items in the same section and don't stop until the last item on the last page. Copy names, descriptions and prices exactly as printed; never invent, correct, translate or round anything. Put the diet and allergen marks the menu gives each item (its letters, symbols and key) in tags, and leave those marks out of the name; never add a mark the menu doesn't give. Keep the menu's own section order. Skip decorative text, logos, navigation and page numbers. Also fill in style with how the printed menu looks: its colours, kinds of typeface, capitals and layout." }
        ]
      }]
    })
  });
  let result = null;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  // Every paid read is counted toward the month's Claude spend (owner, Nov 19, 2026), even one that then fails below.
  if (result?.usage) await recordAiSpend(env, { purpose: "menu_read", model: result.model || model, input_tokens: result.usage.input_tokens, output_tokens: result.usage.output_tokens });
  if (!response.ok) {
    throw new Error(`Menu reading failed: ${result?.error?.message || `Anthropic API returned HTTP ${response.status}`}`);
  }
  const read = (result?.content || []).find((block) => block.type === "tool_use" && block.name === "record_menu")?.input;
  if (!read) throw new Error("Menu reading returned no menu");
  // Marks written in brackets ("Garden Salad (V, GF)") join the reader's tags (stage 15, Nov 17, 2026).
  const menu = tagMenu(read);
  const { text, itemCount } = formatExtractedMenu(menu);
  if (itemCount === 0) throw new Error("No menu items could be read from the menu");
  return {
    menu,
    text,
    extraction: {
      model: result.model || null,
      item_count: itemCount,
      unreadable: String(menu.unreadable || "").slice(0, 500),
      input_tokens: result.usage?.input_tokens ?? null,
      output_tokens: result.usage?.output_tokens ?? null
    }
  };
}

// The menu's own colours from the read, as the "#a8322d, #2b2b2b" text the page design takes, or null.
function menuColors(menu) {
  const colors = (Array.isArray(menu?.colors) ? menu.colors : [])
    .map((value) => String(value || "").trim().toLowerCase())
    .filter((value) => /^#[0-9a-f]{6}$/.test(value))
    .slice(0, 3);
  return colors.length ? colors.join(", ") : null;
}

async function structureMenuText(text, env) {
  return readMenuWithClaude({ type: "text", text: `MENU TEXT:\n${String(text).slice(0, 60000)}` }, env);
}

// Menu files the reader takes (Nov 25, 2026: Word .docx added). A Word menu is sent as its text; a PDF as a document;
// a photo as an image.
const MENU_FILE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", DOCX_MIME]);
const MENU_FILE_HINT = "a Word document (.docx), a PDF or a photo (PNG, JPEG or WebP)";

async function menuFileBlock(bytes, mime) {
  if (mime === DOCX_MIME) {
    const { text } = await readDocx(bytes);
    if (!text.trim()) throw new Error("The Word document has no text in it");
    return { type: "text", text: `MENU TEXT (from a Word document; tabs and " | " separate columns):\n${text}` };
  }
  const data = bytesToBase64(bytes);
  return mime === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: mime, data } }
    : { type: "image", source: { type: "base64", media_type: mime, data } };
}

async function extractMenuFromFile(asset, env) {
  if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not configured");
  if (!env.ASSETS) throw new Error("R2 ASSETS binding is not available");
  const mime = String(asset.mime_type || "").toLowerCase();
  if (!MENU_FILE_TYPES.has(mime)) {
    throw new Error(`Menu file type ${mime || "unknown"} is not supported`);
  }
  const object = await env.ASSETS.get(asset.storage_key);
  if (!object) throw new Error("Menu file is missing from storage");
  const fileBlock = await menuFileBlock(new Uint8Array(await object.arrayBuffer()), mime);
  const read = await readMenuWithClaude(fileBlock, env);
  return { requested_url: null, resolved_url: "", content_type: mime, text: read.text, menu: read.menu, extraction: read.extraction };
}

export {
  ANTHROPIC_MESSAGES_ENDPOINT,
  MENU_EXTRACTION_MODEL,
  MENU_EXTRACTION_TOOL,
  formatExtractedMenu,
  menuColors,
  readMenuWithClaude,
  structureMenuText,
  extractMenuFromFile,
  menuFileBlock,
  MENU_FILE_TYPES,
  MENU_FILE_HINT
};
