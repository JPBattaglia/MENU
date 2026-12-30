import { DESIGN_KEYS } from "../producers/website/templates/index.js";
import { insertFunnelEvent } from "./funnel.js";
import { createPendingOrder } from "./orders.js";
import { CheckoutValidationError, appendCheckoutLineItem, normalizeCheckoutItems } from "./quote.js";
import { jsonResponse, normalizeName, normalizeNullableText, nowIso } from "../lib/http.js";
import { stripeRequest } from "../lib/stripe.js";
import { buildSubscriptionCart, appendSubscriptionParams } from "../subscriptions/checkout.js";
import { siteClaim } from "../subscriptions/site-claim.js";
import { pausedForSale, pausedMessage } from "../lib/switches.js";
import { domainForCheckout } from "../producers/website/domain-purchase.js";
import { handleCheckoutCompleted } from "./webhook.js";
import { EXTRA_PAGE_CENTS, extraPageCount } from "../marketing/website-preview.js";


// One checkout for both environments. "sandbox" uses the Stripe test key and inline prices;
// "live" uses the live key and the catalog's live price IDs. A cart with a plan or bundle
// becomes a subscription-mode session (stage 3); anything else stays a one-time payment.
// A site generator choice: a finished preview and one of the nine designs.
async function siteChoice(env, choice) {
  const token = String(choice?.token || "");
  const design = String(choice?.design || "");
  if (!/^[a-f0-9]{36}$/.test(token) || !DESIGN_KEYS.includes(design)) return null;
  const row = await env.DB.prepare(`SELECT status FROM website_previews WHERE token = ?`).bind(token).first();
  return row?.status === "READY" ? { token, design } : null;
}

async function plusOnSale(env) {
  return Boolean(await env.DB.prepare(`SELECT 1 AS ok FROM offers WHERE code = 'MENU_PLUS' AND status = 'ACTIVE' AND is_public = 1`).first().catch(() => null));
}

async function createCheckout(request, env, environment) {
  const live = environment === "live";
  try {
    if (!env.DB) {
      return jsonResponse({ ok: false, error: "D1 binding DB is not available" }, 500);
    }
    if (live ? !env.STRIPE_SECRET_KEY : !env.STRIPE_SECRET_KEY_TEST) {
      return jsonResponse({ ok: false, error: live ? "Stripe live secret key is not configured" : "Stripe sandbox secret key is not configured" }, 500);
    }
    let data;
    try {
      data = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
    }
    const itemsInput = Array.isArray(data?.items) ? data.items : [];
    // Plans and bundles are split out first; everything else goes through the one-time catalog.
    const cart = await buildSubscriptionCart(itemsInput, data, env, environment);
    const normalizedItems = await normalizeCheckoutItems(cart.oneTimeInputs, env, data, { requirePublic: live, environment });
    cart.validateSetups(normalizedItems);
    if (normalizedItems.length === 0 && !cart.plan) {
      return jsonResponse({ ok: false, error: "No valid active public offers selected" }, 400);
    }
    if (live) {
      // Owner on/off switches: a service whose Selling switch is off can't be bought (test mode is untouched).
      const paused = await pausedForSale(env, [cart.plan?.offerCode, ...(cart.plan?.includes || []), ...normalizedItems.map((item) => item.offerCode)]);
      if (paused) return jsonResponse({ ok: false, paused: true, error: pausedMessage(paused) }, 409);
    }
    if (live) {
      for (const item of normalizedItems) {
        if (!item.menuPackage && !item.inlinePrice && !item.stripePriceId) {
          return jsonResponse({ ok: false, error: `No live Stripe price is configured for ${item.offerCode}` }, 500);
        }
      }
    }
    // Menus are sold with a plan (owner, Nov 19, 2026: Plus, Pro or Max, "no FREE"), never on their own: on the live site a
    // regular Online Menu + QR needs a plan that keeps it online (Plus, Menu Care, a bundle or your own plan with it).
    // Sandbox stays open, so the self-tests and the owner's own tests of the older one-time order keep working.
    if (live && normalizedItems.some((item) => String(item.offerCode).toUpperCase() === "ONLINE_MENU_QR")
      && !(cart.plan?.includes || []).some((code) => code === "MENU_PLUS" || code === "MENU_CARE")
      && await plusOnSale(env)) {
      return jsonResponse({ ok: false, error: "Your online menu comes with a plan: MΞNU Plus, Pro or Max. Choose one to check out." }, 400);
    }
    if (cart.plan && !normalizeName(data?.customer?.business || data?.business)) {
      return jsonResponse({ ok: false, error: "Business name is required for a monthly plan" }, 400);
    }
    // Your Website (site files): the design chosen in the site generator rides on the order item.
    const siteItem = normalizedItems.find((item) => String(item.offerCode).toUpperCase() === "SITE_FILES");
    let claim = null;
    if (siteItem) {
      const choice = await siteChoice(env, data?.site_choice);
      if (!choice) return jsonResponse({ ok: false, error: "Choose your design in the site generator first: menu-made.com/website-design.html" }, 400);
      siteItem.extraMetadata = { ...(siteItem.extraMetadata || {}), site_preview: choice.token, site_design: choice.design };
      // "Pick your website" from a signed link (site-claim.js): filed under the plan's business, free on a yearly plan.
      if (data?.site_claim && !cart.plan) {
        claim = await siteClaim(env, data.site_claim, environment);
        if (!claim) return jsonResponse({ ok: false, error: "This website link is no longer active. Open the newest one from your account: menu-made.com/account.html" }, 400);
        data.customer = { ...(data.customer || {}), business: claim.businessName };
        siteItem.extraMetadata.claimed_by = claim.subscriptionId;
        if (claim.free) {
          siteItem.extraMetadata.site_waived_cents = siteItem.priceCents;
          siteItem.priceCents = 0;
          siteItem.inlinePrice = true;
        }
      }
      // A full site (owner, Dec 8, 2026): each page beyond Home, Menu, About and Contact is $50, on the same line.
      const stored = env.ASSETS ? await env.ASSETS.get(`website-previews/${choice.token}/data.json`).catch(() => null) : null;
      let previewData = null;
      try { previewData = stored ? JSON.parse(await stored.text()) : null; } catch { previewData = null; }
      const extraPages = extraPageCount(previewData?.site);
      if (extraPages > 0) {
        siteItem.priceCents += extraPages * EXTRA_PAGE_CENTS;
        siteItem.inlinePrice = true;
        siteItem.extraMetadata.extra_pages = extraPages;
      }
      // A domain bought with the hosted site (Nov 7, 2026): checked live now, priced at cost + $5, charged on the same line.
      if (data?.domain) {
        const domain = await domainForCheckout(env, data.domain, { plan: claim ? { includes: ["WEBSITE_CARE"] } : cart.plan });
        siteItem.priceCents += domain.price_cents;
        siteItem.inlinePrice = true;
        siteItem.domain = domain;
        siteItem.extraMetadata.domain = domain;
      }
    } else if (data?.domain) {
      return jsonResponse({ ok: false, error: "A domain comes with Your Website. Choose your design first: menu-made.com/website-design.html" }, 400);
    }
    // Orders started on ninobattaglia.com (Nino design services) return there after Stripe.
    const returnTo = data?.return_to === "nino" ? "nino" : null;
    if (returnTo) for (const item of normalizedItems) item.extraMetadata = { ...(item.extraMetadata || {}), return_to: returnTo };
    const orderItems = cart.plan ? [...normalizedItems, cart.orderItem()] : normalizedItems;
    const pending = await createPendingOrder(data, orderItems, env, environment);
    pending.returnTo = returnTo;
    if (!pending.ok) {
      return jsonResponse({ ok: false, error: pending.error }, pending.status);
    }
    // A holiday menu already covered by an order for both holidays has nothing to charge: no Stripe page, straight
    // to the Success page (see completePrepaidHoliday).
    if (!cart.plan && normalizedItems.length === 1 && normalizedItems[0].holiday?.prepaid === true && normalizedItems[0].priceCents === 0) {
      return jsonResponse({ ok: true, environment, order_id: pending.orderId, url: await finishWithoutPayment(env, environment, pending), prepaid: true });
    }
    if (!cart.plan && normalizedItems.length === 1 && claim?.free && normalizedItems[0].priceCents === 0) {
      return jsonResponse({ ok: true, environment, order_id: pending.orderId, url: await finishWithoutPayment(env, environment, pending), prepaid: true });
    }
    const opened = await openStripeSession(env, environment, { cart, normalizedItems, orderItems, pending, tracking: data?.tracking || {} });
    if (!opened.ok) {
      return jsonResponse({ ok: false, order_id: pending.orderId, stripe_error: opened.stripeError }, opened.status);
    }
    return jsonResponse({
      ok: true,
      environment,
      order_id: pending.orderId,
      url: opened.url,
      ...(cart.plan ? { mode: "subscription", plan: cart.plan.offerCode, interval: cart.plan.interval } : {})
    });
  } catch (error) {
    return jsonResponse(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      error instanceof CheckoutValidationError ? error.status : 500
    );
  }
}

// Builds the Stripe Checkout Session for an order that already exists (new checkouts, and the abandoned-checkout
// "Finish checkout" link, which reopens the same order so its uploaded menu and notes carry over).
async function openStripeSession(env, environment, { cart, normalizedItems, orderItems, pending, tracking = {}, resumed = false }) {
    const params = new URLSearchParams();
    params.append("mode", cart.plan ? "subscription" : "payment");
    if (pending.returnTo === "nino") {
      params.append("success_url", `https://ninobattaglia.com/design-thanks.html?order_id=${encodeURIComponent(pending.orderId)}`);
      params.append("cancel_url", "https://ninobattaglia.com/services.html#design-services");
    } else {
      params.append("success_url", `https://menu-made.com/checkoutsuccess.html?session_id={CHECKOUT_SESSION_ID}&order_id=${encodeURIComponent(pending.orderId)}`);
      params.append("cancel_url", "https://menu-made.com/checkoutcancel.html");
    }
    if (cart.stripeCustomerId) {
      params.append("customer", cart.stripeCustomerId);
    } else {
      params.append("customer_email", pending.email);
    }
    params.append("metadata[order_id]", pending.orderId);
    params.append("metadata[environment]", environment);
    params.append("metadata[name]", pending.name);
    params.append("metadata[business]", pending.businessName);
    params.append("metadata[email]", pending.email);
    params.append("metadata[phone]", pending.phone);
    params.append("metadata[notes]", pending.notes);
    params.append("metadata[services]", orderItems.map((item) => item.offerName).join(", "));
    if (tracking.visitor_id) params.append("metadata[visitor_id]", String(tracking.visitor_id));
    if (tracking.session_id) params.append("metadata[visitor_session_id]", String(tracking.session_id));
    if (tracking.source) params.append("metadata[source]", String(tracking.source));
    if (tracking.medium) params.append("metadata[medium]", String(tracking.medium));
    if (tracking.campaign) params.append("metadata[campaign]", String(tracking.campaign));
    // Taxed items (the Nino flyer): Stripe Tax adds sales tax from the billing address collected at checkout.
    const autoTax = !cart.plan && normalizedItems.some((item) => item.taxCode);
    // A domain is registered in the buyer's name: the registry needs their address and phone.
    const domainBought = normalizedItems.some((item) => item.domain);
    // A setup made free by a yearly plan (menu setup) stays on the order but has nothing to charge.
    const lines = cart.plan ? normalizedItems.filter((item) => item.priceCents > 0) : normalizedItems;
    lines.forEach((item, index) => appendCheckoutLineItem(params, item, index, environment, { autoTax }));
    if (autoTax || domainBought) params.append("billing_address_collection", "required");
    if (domainBought) params.append("phone_number_collection[enabled]", "true");
    if (autoTax) {
      params.append("automatic_tax[enabled]", "true");
      if (cart.stripeCustomerId) params.append("customer_update[address]", "auto");
    }
    if (cart.plan) {
      appendSubscriptionParams(params, cart, lines.length, environment, pending);
    }
    if (resumed) params.append("metadata[resumed]", "1");
    let stripeData;
    try {
      stripeData = await stripeRequest(env, environment, "/v1/checkout/sessions", { method: "POST", params });
    } catch (stripeError) {
      // A failed reopen leaves the order as it was (still payable from a later click); a failed first open closes it.
      if (!resumed) {
        await env.DB.prepare(`
            UPDATE orders SET status = 'FAILED', payment_status = 'FAILED', updated_at = ? WHERE id = ?
          `).bind(nowIso(), pending.orderId).run();
      }
      return { ok: false, status: stripeError.status || 500, stripeError: stripeError.body || stripeError.message };
    }
    if (!stripeData?.url) {
      if (!resumed) {
        await env.DB.prepare(`
            UPDATE orders SET status = 'FAILED', payment_status = 'FAILED', updated_at = ? WHERE id = ?
          `).bind(nowIso(), pending.orderId).run();
      }
      return { ok: false, status: 500, stripeError: stripeData };
    }
    await env.DB.prepare(`
        UPDATE orders SET stripe_checkout_session_id = ?, updated_at = ? WHERE id = ?
      `).bind(stripeData.id, nowIso(), pending.orderId).run();
    for (const item of orderItems) {
      await insertFunnelEvent(env, {
        event_type: "CHECKOUT_STARTED",
        visitor_id: normalizeNullableText(tracking.visitor_id),
        session_id: normalizeNullableText(tracking.session_id),
        offer_id: item.offerId,
        offer_version_id: item.offerVersionId,
        order_id: pending.orderId,
        source: normalizeNullableText(tracking.source),
        medium: normalizeNullableText(tracking.medium),
        campaign: normalizeNullableText(tracking.campaign),
        referrer: normalizeNullableText(tracking.referrer),
        landing_path: normalizeNullableText(tracking.landing_path),
        metadata: { environment, stripe_checkout_session_id: stripeData.id, ...(resumed ? { resumed: true } : {}) }
      });
    }
    return { ok: true, url: stripeData.url, sessionId: stripeData.id };
}

// The second menu of an order for both holidays (owner, Nov 12, 2026: "It shouldn't have to go through the checkout at
// all ... it should just go straight to Success page and process the email for the final product"). There is nothing
// to charge, so no Stripe session is opened: the order is created, marked paid by the same code a Stripe payment
// runs (handleCheckoutCompleted), and production starts. Its session id is made up, with Stripe's own prefix for the
// environment so everything that tells test from live by that prefix still does; it does not exist at Stripe.
// Returns { ok, url } with the Success page for the order, or { ok: false } when the email is not owed this menu.
async function completePrepaidHoliday(env, environment, { token, email, name = "", business = "", phone = "", requestId = "" }) {
  const data = { items: [{ code: "HOLIDAY_MENU" }], holiday_preview: token,
    customer: { email, name: name || business || email, business, phone, notes: requestId ? `Document ref: ${requestId}` : "" } };
  const items = await normalizeCheckoutItems(data.items, env, data, { requirePublic: environment === "live", environment });
  if (items.length !== 1 || items[0].holiday?.prepaid !== true || items[0].priceCents !== 0) return { ok: false, error: "This holiday menu is not covered by an earlier order." };
  const pending = await createPendingOrder(data, items, env, environment);
  if (!pending.ok) return { ok: false, error: pending.error };
  return { ok: true, orderId: pending.orderId, url: await finishWithoutPayment(env, environment, pending) };
}

// Marks an order with nothing to charge as paid and starts it, and returns its Success page.
async function finishWithoutPayment(env, environment, pending) {
  const sessionId = `${environment === "sandbox" ? "cs_test_" : "cs_live_"}prepaid${pending.orderId.replace(/-/g, "")}`;
  await env.DB.prepare(`UPDATE orders SET stripe_checkout_session_id = ?, updated_at = ? WHERE id = ?`).bind(sessionId, nowIso(), pending.orderId).run();
  await handleCheckoutCompleted({ id: `evt_prepaid${pending.orderId.replace(/-/g, "")}`, type: "checkout.session.completed", data: { object: {
    id: sessionId, payment_intent: null, amount_total: 0, currency: "usd", payment_status: "paid", mode: "payment", total_details: { amount_tax: 0 },
    metadata: { order_id: pending.orderId, environment, email: pending.email, name: pending.name, business: pending.businessName, prepaid: "both_holidays" } } } }, env);
  return `https://menu-made.com/checkoutsuccess.html?session_id=${sessionId}&order_id=${encodeURIComponent(pending.orderId)}`;
}

function createCheckoutSessionTest(request, env) {
  return createCheckout(request, env, "sandbox");
}

function createCheckoutSession(request, env) {
  return createCheckout(request, env, "live");
}

export {
  completePrepaidHoliday,
  openStripeSession,
  createCheckout,
  createCheckoutSessionTest,
  createCheckoutSession
};
