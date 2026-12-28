// No setup fee on any MΞNU plan (owner, Dec 28, 2026). The Menu-made app's content (hybrid.js) still words it as the
// holiday waiver "through Dec 31"; this gives it the permanent wording as it is sent to the app. Once hybrid.js itself
// says "no setup fee" and "tri-fold to-go menu", delete this file, its use in worker.js and SETUP_WAIVER in checkout/quote.js.
const WORDS = [
  ["Free setup on any MΞNU plan (normally $149) until Dec 31. ", ""],
  ["Holiday special: no $149 setup on Plus or Pro through Dec 31; MΞNU Max never has one.", "No setup fee on any plan."],
  ["with no $149 setup through Dec 31", "with no setup fee"],
  ["no setup through Dec 31", "no setup fee"],
  ["Max has no setup fee and we make your changes", "with Max we make your changes"],
  // The tri-fold is called the "tri-fold to-go menu" everywhere customers see it (owner, Dec 28, 2026).
  ["the tri-fold and table tent", "the tri-fold to-go menu and table tent"],
  ["a tri-fold and QR table tents", "a tri-fold to-go menu and QR table tents"]
];

function noSetupWords(value) {
  if (typeof value === "string") return WORDS.reduce((text, [from, to]) => text.replaceAll(from, to), value);
  if (Array.isArray(value)) return value.map(noSetupWords);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, noSetupWords(v)]));
  return value;
}

// Only a normal JSON answer is reworded; anything else (errors, preflights, 304s) passes through untouched.
async function withNoSetupWords(response) {
  if (response.status !== 200 || !/json/i.test(response.headers.get("content-type") || "") || !response.body) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(noSetupWords(await response.json())), { status: 200, headers });
}

export { noSetupWords, withNoSetupWords };
