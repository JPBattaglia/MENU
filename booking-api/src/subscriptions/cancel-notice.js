// When a customer cancels a plan that keeps their menu online (owner, Dec 25, 2026: "yes" to an email with the offline
// date and a button to restart, and the same notice on the account page). The menu stays online for 30 days after the
// plan ends, then goes offline (producers/menu-qr/hosting-renewal.js). One email per end date: sent when the cancel is
// scheduled, or when the plan ends if it stopped with no notice (cancelled at once, or its payments failed).
import { publicBaseUrl } from "../lib/config.js";
import { brandedEmailHtml, escapeHtml, sendTransactionalEmail } from "../lib/email.js";
import { simplePage } from "../lib/http.js";
import { signLinkToken, verifyLinkToken } from "../lib/links.js";
import { hostedMenu } from "../producers/google-visibility/sources.js";
import { GRACE_DAYS, formatDate, menuHostingState, newestMenuProject, paidYearEnd, renewalLink } from "../producers/menu-qr/hosting-renewal.js";
import { siteEnding } from "../producers/website-care/hosting.js";
import { billingPortalLink } from "./portal.js";

const KIND = "plan_restart";
// A yearly plan can be cancelled a year before it ends: the link still works after the menu went offline.
const LINK_TTL_DAYS = 760;
const DAY = 86400000;
const TEMPLATE = "plan_cancelled_menu_v1";

async function restartLink(env, subscriptionId) {
  const token = await signLinkToken(env, { kind: KIND, id: subscriptionId, ttlDays: LINK_TTL_DAYS });
  return `${publicBaseUrl(env)}/api/plan-restart/${subscriptionId}?t=${encodeURIComponent(token)}`;
}

// What cancelling means for this business's menu, or null when nothing is ending: another plan still covers it, it has
// no menu with us, it is the owner's gift (comp), or a paid first year still runs.
async function menuCancelState(env, businessId, now = new Date()) {
  const subs = (await env.DB.prepare(`
      SELECT s.id, s.status, s.cancel_at_period_end, s.current_period_end, MAX(e.status = 'ACTIVE') AS active, MAX(e.status = 'SUSPENDED') AS suspended,
             MAX(COALESCE(e.ends_at, '')) AS ended_at
      FROM entitlements e JOIN subscriptions s ON s.id = e.subscription_id
      WHERE e.business_id = ? AND e.entitlement_type IN ('MENU_CARE', 'MENU_PLUS')
      GROUP BY s.id
    `).bind(businessId).all()).results || [];
  if (!subs.length || subs.some((s) => Number(s.suspended))) return null;
  const active = subs.filter((s) => Number(s.active));
  if (active.some((s) => !Number(s.cancel_at_period_end) || !s.current_period_end)) return null;
  const menu = await hostedMenu(env, businessId);
  if (!menu) return null;
  const state = await menuHostingState(env, businessId, now);
  if (state.reason === "comp" || state.reason === "free_plan" || state.reason === "unknown") return null;
  if (active.length) {
    const last = active.sort((a, b) => Date.parse(b.current_period_end) - Date.parse(a.current_period_end))[0];
    const yearEnd = await paidYearEnd(env, businessId);
    const covered = Math.max(Date.parse(last.current_period_end), yearEnd ? Date.parse(yearEnd) : 0);
    return { status: "ENDING", scheduled: true, subscriptionId: last.id, menu, plan_ends_at: last.current_period_end, offline_at: new Date(covered + GRACE_DAYS * DAY).toISOString() };
  }
  if (state.reason !== "grace" && state.reason !== "offline" && state.reason !== "covered") return null;
  const last = subs.sort((a, b) => String(b.ended_at).localeCompare(String(a.ended_at)))[0];
  return { status: state.reason === "offline" ? "OFFLINE" : "ENDING", scheduled: false, subscriptionId: last.id, menu, plan_ends_at: last.ended_at, offline_at: state.offlineAt };
}

// Called with every synced subscription (webhooks and the daily pass). Sends once per plan end date.
async function noticeCancelledPlan(env, subscription, now = new Date()) {
  const row = await env.DB.prepare(`
      SELECT s.status, s.cancel_at_period_end, o.name AS plan_name, c.email, c.first_name, b.name AS business_name
      FROM subscriptions s JOIN customers c ON c.id = s.customer_id JOIN businesses b ON b.id = s.business_id LEFT JOIN offers o ON o.id = s.offer_id
      WHERE s.id = ?
    `).bind(subscription.id).first();
  const ended = ["CANCELLED", "EXPIRED"].includes(row?.status);
  if (!row?.email) return null;
  // The hosted website goes offline on the same terms (owner, Dec 29, 2026), also after a move from Pro or Max to Plus.
  const site = await siteEnding(env, subscription.businessId, now).catch(() => null);
  const state = !ended && !Number(row.cancel_at_period_end) ? null : await menuCancelState(env, subscription.businessId, now);
  if (!state || state.subscriptionId !== subscription.id || state.status === "OFFLINE") return site ? noticeSiteEnding(env, subscription, row, site) : null;
  const key = `plan-cancelled/${subscription.id}/${String(state.plan_ends_at).slice(0, 10)}`;
  const sent = await env.DB.prepare(`
      SELECT 1 FROM communications WHERE template_key = ? AND status = 'SENT' AND json_extract(metadata_json, '$.idempotency_key') = ? LIMIT 1
    `).bind(TEMPLATE, key).first();
  if (sent) return { ok: true, duplicate: true };
  const plan = /plan$/i.test(row.plan_name || "plan") ? row.plan_name || "plan" : `${row.plan_name} plan`, business = row.business_name, ends = formatDate(state.plan_ends_at), offline = formatDate(state.offline_at);
  const link = await restartLink(env, subscription.id);
  const greeting = row.first_name ? `Hi ${row.first_name},` : "Hi,";
  const lead = state.scheduled
    ? `Your ${plan} is cancelled. It runs until ${ends}, and you won't be billed for it again.`
    : `Your ${plan} ended on ${ends}.`;
  const what = `${business}'s online menu stays online until ${offline}. After that, guests who scan your QR code will see that the menu isn't available.${site ? ` Your website stays online until ${formatDate(site.offline_at)}, then goes offline too.` : ""}`;
  const back = "Changed your mind? Nothing is deleted. Restart your plan and your menu keeps the same link and QR code, so there's nothing to reprint."
    + (site ? " Your website comes back at the same address." : "");
  return sendTransactionalEmail(env, {
    to: row.email,
    subject: `${business}'s online menu goes offline on ${offline}`,
    html: brandedEmailHtml({
      preheader: `Your menu stays online until ${offline}. Restart any time at the same link and QR code.`,
      eyebrow: "PLAN CANCELLED",
      heading: `Your menu stays online until ${offline}`,
      paragraphs: [greeting, lead, what, back].map(escapeHtml),
      rows: [["Your menu", state.menu], [state.scheduled ? "Plan ends" : "Plan ended", ends], ["Goes offline", offline], ...(site ? [["Your website", site.url], ["Website offline", formatDate(site.offline_at)]] : [])],
      buttons: [{ label: "Restart my plan", url: link, primary: true }],
      footnote: "Questions? Reply to this email."
    }),
    text: `${greeting}\n\n${lead}\n\n${what}\n\n${back}\n\nYour menu: ${state.menu}\nGoes offline: ${offline}${site ? `\nYour website: ${site.url}\nWebsite goes offline: ${formatDate(site.offline_at)}` : ""}\n\nRestart my plan: ${link}\n\nQuestions? Reply to this email.`,
    idempotencyKey: key,
    purpose: "PLAN_CANCELLED",
    templateKey: TEMPLATE,
    context: { customerId: subscription.customerId, businessId: subscription.businessId }
  });
}

// Only the website is ending: the customer moved to a plan without hosting, or never had a menu with us.
async function noticeSiteEnding(env, subscription, row, site) {
  const template = "plan_site_ending_v1";
  const key = `site-ending/${subscription.id}/${String(site.plan_ends_at).slice(0, 10)}`;
  const sent = await env.DB.prepare(`
      SELECT 1 FROM communications WHERE template_key = ? AND status = 'SENT' AND json_extract(metadata_json, '$.idempotency_key') = ? LIMIT 1
    `).bind(template, key).first();
  if (sent) return { ok: true, duplicate: true };
  const offline = formatDate(site.offline_at), link = await restartLink(env, subscription.id);
  const lines = [row.first_name ? `Hi ${row.first_name},` : "Hi,",
    `${row.business_name}'s website is hosted with MΞNU Pro and Max. Your plan with hosting ${Date.parse(site.plan_ends_at) > Date.now() ? "ends" : "ended"} on ${formatDate(site.plan_ends_at)}, so the website stays online until ${offline}, then goes offline.`,
    "Want to keep it? Move back to Pro or Max and it stays at the same address. Nothing is deleted."];
  return sendTransactionalEmail(env, {
    to: row.email,
    subject: `${row.business_name}'s website goes offline on ${offline}`,
    html: brandedEmailHtml({ preheader: `Your website stays online until ${offline}.`, eyebrow: "YOUR WEBSITE", heading: `Your website stays online until ${offline}`,
      paragraphs: lines.map(escapeHtml), rows: [["Your website", site.url], ["Goes offline", offline]],
      buttons: [{ label: "Keep my website", url: link, primary: true }], footnote: "Questions? Reply to this email." }),
    text: `${lines.join("\n\n")}\n\nYour website: ${site.url}\nGoes offline: ${offline}\n\nKeep my website: ${link}\n\nQuestions? Reply to this email.`,
    idempotencyKey: key, purpose: "PLAN_CANCELLED", templateKey: template,
    context: { customerId: subscription.customerId, businessId: subscription.businessId }
  });
}

// GET /api/plan-restart/<subscription>?t=  While the plan still runs, the billing page (where the cancel is undone);
// once it has ended, the page that starts a new plan for the same menu, link and QR code.
async function handlePlanRestart(request, env, subscriptionId) {
  const token = new URL(request.url).searchParams.get("t") || "";
  const payload = await verifyLinkToken(env, token, [KIND], subscriptionId);
  if (!payload) return simplePage(404, "Link not found", `<p>This link isn't valid.</p><p><a class="btn" href="/account.html">Your account</a></p>`);
  if (payload.expired) return simplePage(410, "This link has expired", `<p>You can restart your plan from your account.</p><p><a class="btn" href="/account.html">Your account</a></p>`);
  const sub = await env.DB.prepare(`SELECT id, business_id, status FROM subscriptions WHERE id = ?`).bind(subscriptionId).first();
  if (!sub) return simplePage(404, "Plan not found", "<p>We couldn't find this plan.</p>");
  let to;
  if (!["CANCELLED", "EXPIRED"].includes(sub.status)) to = await billingPortalLink(env, sub.id);
  else {
    const project = await newestMenuProject(env, sub.business_id);
    to = project ? await renewalLink(env, project) : `${publicBaseUrl(env)}/contact.html?plan=MENU_PLUS`;
  }
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

export { handlePlanRestart, menuCancelState, noticeCancelledPlan, restartLink };
