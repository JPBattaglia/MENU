// "Pick your website" (owner, Dec 29, 2026: Pro and Max include a hosted website). A customer who took the plan before
// choosing a design picks it later from a signed link in the welcome email or their account. The link names one
// subscription, so the site is filed under that business and hosted by that plan. Building it is included with a
// yearly plan, once; with a monthly plan it is the usual $299. Typing someone's email never does this: only the link.
import { publicBaseUrl } from "../lib/config.js";
import { signLinkToken, verifyLinkToken } from "../lib/links.js";

const CLAIM_KIND = "siteclaim";
const CLAIM_TTL_DAYS = 400;

// The plan behind a claim: active, with a menu and website hosting. free = yearly, and no website bought or made yet.
async function planForSite(env, subscriptionId, environment = null) {
  const row = await env.DB.prepare(`
      SELECT s.id, s.business_id, s.billing_interval, b.name AS business_name,
        (SELECT json_extract(e.metadata_json, '$.environment') FROM entitlements e WHERE e.subscription_id = s.id LIMIT 1) AS environment,
        EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id JOIN offers f ON f.id = i.offer_id
          WHERE o.business_id = s.business_id AND f.code = 'SITE_FILES' AND o.payment_status IN ('PAID', 'PARTIALLY_REFUNDED')) AS has_site
      FROM subscriptions s JOIN businesses b ON b.id = s.business_id
      WHERE s.id = ? AND s.status IN ('ACTIVE', 'TRIALING')
        AND EXISTS (SELECT 1 FROM entitlements e WHERE e.subscription_id = s.id AND e.entitlement_type = 'WEBSITE_CARE' AND e.status = 'ACTIVE')
        AND EXISTS (SELECT 1 FROM entitlements e WHERE e.subscription_id = s.id AND e.entitlement_type = 'MENU_PLUS' AND e.status = 'ACTIVE')
    `).bind(subscriptionId).first();
  if (!row || (environment && row.environment !== environment)) return null;
  return { subscriptionId: row.id, businessId: row.business_id, businessName: row.business_name, hasSite: Boolean(row.has_site),
    free: row.billing_interval === "YEAR" && !row.has_site };
}

// The link for a plan with no website yet, or null.
async function siteClaimLink(env, subscriptionId) {
  const plan = await planForSite(env, subscriptionId);
  if (!plan || plan.hasSite) return null;
  const token = await signLinkToken(env, { kind: CLAIM_KIND, id: subscriptionId, ttlDays: CLAIM_TTL_DAYS });
  const then = new URLSearchParams({ claim: token, ...(plan.free ? { free: "1" } : {}) }).toString();
  return { url: `${publicBaseUrl(env)}/website-design.html?then=${encodeURIComponent(then)}#try-free`, free: plan.free };
}

async function siteClaim(env, token, environment) {
  let id = "";
  try { id = JSON.parse(atob(String(token || "").split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).i; } catch { return null; }
  const payload = await verifyLinkToken(env, token, [CLAIM_KIND], id);
  if (!payload || payload.expired) return null;
  return planForSite(env, id, environment);
}

export { CLAIM_KIND, planForSite, siteClaim, siteClaimLink };
