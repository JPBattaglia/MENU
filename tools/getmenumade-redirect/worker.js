// getmenumade.com -> menu-made.com (owner, Dec 13, 2026).
// The short domain is for printed material (walk-in cards, flyers). Every visit lands on the same path on
// menu-made.com with utm_source=getmenumade&utm_medium=print added (unless the link already carries its own utm_*),
// so funnel.js counts those visits as coming from print. 301 so search engines treat menu-made.com as the only site.
export function redirectUrl(requestUrl) {
  const from = new URL(requestUrl);
  const to = new URL(from.pathname + from.search, "https://menu-made.com");
  if (!to.searchParams.has("utm_source")) {
    to.searchParams.set("utm_source", "getmenumade");
    if (!to.searchParams.has("utm_medium")) to.searchParams.set("utm_medium", "print");
  }
  return to.toString();
}

export default {
  fetch(request) {
    return new Response(null, {
      status: 301,
      headers: { Location: redirectUrl(request.url), "Cache-Control": "public, max-age=3600" },
    });
  },
};
