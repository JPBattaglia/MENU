// Watermarked logos on website previews (owner, Dec 8, 2026: "I need to find a way so that they can't take that logo
// and use it", "add watermark and make it a paid item that come with the site package only"). A preview shows the
// logo small (at most 260 x 160) with "PREVIEW" across it, drawn by a real browser (Cloudflare Browser Run, the
// BROWSER binding, as in producers/menu-qr/browser-pdf.js) into one flat PNG, so saving the image from the preview
// gives only that. The clean file stays in R2 for the site they buy. Drawn once per logo and kept beside it.
// Small words (owner, Dec 8, 2026: "make the watermark PREVIEW words smaller so they can still see the logo").
//   watermarkLogo(env, bytes, mime) -> Uint8Array (PNG) | null
const STAMP_VERSION = 2;     // part of the kept copy's name: a new stamp draws every logo again
const TIMEOUT_MS = 20000;
const WIDTH = 260, HEIGHT = 160;

function watermarkHtml(bytes, mime) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const src = `data:${mime};base64,${btoa(bin)}`;
  const word = (x, y) => `<text x="${x}" y="${y}" transform="rotate(-24 ${x} ${y})">PREVIEW</text>`;
  const words = [];
  for (let y = -20; y < HEIGHT + 40; y += 30) for (let x = -40; x < WIDTH + 60; x += 86) words.push(word(x + ((y / 30) % 2 ? 43 : 0), y));
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:transparent}
#w{position:relative;display:inline-block;line-height:0}
#w img{display:block;max-width:${WIDTH}px;max-height:${HEIGHT}px;width:auto;height:auto}
#w svg{position:absolute;inset:0;width:100%;height:100%;-webkit-mask:url("${src}") center/100% 100% no-repeat;mask:url("${src}") center/100% 100% no-repeat}
#w text{font:700 11px/1 Arial,Helvetica,sans-serif;letter-spacing:1px;fill:#ffffff;fill-opacity:.55;stroke:#0b2733;stroke-opacity:.4;stroke-width:.8px;paint-order:stroke}
</style></head><body><div id="w"><img src="${src}" alt=""><svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${words.join("")}</svg></div></body></html>`;
}

async function watermarkLogo(env, bytes, mime) {
  if (typeof env?.BROWSER?.quickAction !== "function" || !bytes?.length) return null;
  try {
    const response = await Promise.race([
      env.BROWSER.quickAction("screenshot", {
        html: watermarkHtml(bytes, mime),
        selector: "#w",
        viewport: { width: WIDTH + 40, height: HEIGHT + 40 },
        screenshotOptions: { type: "png", omitBackground: true }
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("logo watermark timed out")), TIMEOUT_MS))
    ]);
    if (!response?.ok) { console.warn("logo watermark refused", response?.status); return null; }
    const out = new Uint8Array(await response.arrayBuffer());
    // PNG signature: anything else (a JSON error, an empty body) isn't an image to show.
    if (out.length < 100 || out[0] !== 0x89 || out[1] !== 0x50 || out[2] !== 0x4e || out[3] !== 0x47) return null;
    return out;
  } catch (error) {
    console.warn("logo watermark failed", String(error?.message || error).slice(0, 200));
    return null;
  }
}

// When the browser can't draw it, the preview shows this instead of the clean logo: a plain box saying so.
const LOGO_PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="120" viewBox="0 0 260 120"><rect x="1" y="1" width="258" height="118" rx="14" fill="#f2f5f7" stroke="#9fb3bf" stroke-width="2" stroke-dasharray="6 5"/><text x="130" y="56" text-anchor="middle" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#33505e">Your logo</text><text x="130" y="80" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" fill="#5b7380">shown on the live site</text></svg>`;

export { STAMP_VERSION, watermarkLogo, watermarkHtml, LOGO_PLACEHOLDER };
