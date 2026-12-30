// Is a hosted website still online? (owner, Dec 29, 2026: the website goes the way the menu does.) It is online while a
// plan with hosting runs and for 30 days after the last one ends, then offline. Nothing is deleted: a new plan brings it
// back at the same address. A site that never had a plan with hosting is left alone (nothing to measure against).
const GRACE_DAYS = 30;
const DAY = 86400000;

async function siteHostingState(env, businessId, now = new Date()) {
  const rows = (await env.DB.prepare(`SELECT status, ends_at FROM entitlements WHERE business_id = ? AND entitlement_type = 'WEBSITE_CARE'`).bind(businessId).all()).results || [];
  if (!rows.length) return { online: true, reason: "no_plan" };
  if (rows.some((r) => r.status !== "EXPIRED")) return { online: true, reason: "covered" };
  const ends = rows.map((r) => Date.parse(r.ends_at || "")).filter(Number.isFinite);
  if (!ends.length) return { online: true, reason: "unknown" };
  const last = Math.max(...ends);
  const offlineAt = last + GRACE_DAYS * DAY;
  return { online: now.getTime() < offlineAt, reason: now.getTime() < offlineAt ? "grace" : "offline", endedAt: new Date(last).toISOString(), offlineAt: new Date(offlineAt).toISOString() };
}

// The website that goes offline because a plan is ending or has ended, or null when nothing is ending.
async function siteEnding(env, businessId, now = new Date()) {
  const site = await env.DB.prepare(`SELECT slug, custom_domain, domain_status FROM website_sites WHERE business_id = ? ORDER BY created_at ASC LIMIT 1`).bind(businessId).first();
  if (!site) return null;
  const url = site.custom_domain && site.domain_status === "ACTIVE" ? `https://${site.custom_domain}/` : `https://${site.slug}.menu-made.com/`;
  const active = (await env.DB.prepare(`
      SELECT e.status, s.cancel_at_period_end, s.current_period_end FROM entitlements e JOIN subscriptions s ON s.id = e.subscription_id
      WHERE e.business_id = ? AND e.entitlement_type = 'WEBSITE_CARE' AND e.status != 'EXPIRED'
    `).bind(businessId).all()).results || [];
  if (active.length) {
    if (active.some((s) => s.status !== "ACTIVE" || !Number(s.cancel_at_period_end) || !s.current_period_end)) return null;
    const last = Math.max(...active.map((s) => Date.parse(s.current_period_end)));
    return { url, plan_ends_at: new Date(last).toISOString(), offline_at: new Date(last + GRACE_DAYS * DAY).toISOString() };
  }
  const state = await siteHostingState(env, businessId, now);
  return state.reason === "grace" ? { url, plan_ends_at: state.endedAt, offline_at: state.offlineAt } : null;
}

export { GRACE_DAYS, siteEnding, siteHostingState };
