import { resolveActiveOffer } from "./catalog.js";
import { productForCode, quoteMenuDesign } from "../producers/nino-design/products.js";
import { HOLIDAY_PRICING, OCCASION_NAMES, holidayEndsOn, holidayOnSale, holidayQuote, isOccasion } from "./holiday.js";

// Keep the quoted menu scope with its existing offer/order item, so prepaid
// hosting and extra pages do not create unrelated fulfillment projects.
// New pricing (owner, Nov 19, 2026): "Charge set up fee of $149 then monthly". Hosting is the plan (Plus, Pro or Max),
// so there is no paid first year any more. The $149 is no longer charged with any plan (Dec 28, 2026, setupWaiverOn).
const MENU_PACKAGE_PRICING = Object.freeze({
  setupCents: 14900,
  hostingFirstYearCents: 0,
  includedPages: 3,
  additionalPageCents: 2000,
  maxPages: 50
});

// No setup fee on any MΞNU plan (owner, Dec 28, 2026: yes to removing the $149 "for good"; from Nov 20 it was waived
// through Dec 31). setupCents stays as the menu line's list price: checkout takes it off whenever a plan is bought, the
// line stays on the order so the menu is made, and extra pages are still charged. To bring a fee back for new
// customers, make this return false.
function setupWaiverOn() {
  return true;
}
// Read only by the app content (store-app/hybrid.js), whose dated wording store-app/no-setup-words.js replaces.
const SETUP_WAIVER = Object.freeze({ ends: "Dec 31" });

class CheckoutValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function quoteMenuPackage(menuPages) {
  if (!Number.isInteger(menuPages) || menuPages < 1 || menuPages > MENU_PACKAGE_PRICING.maxPages) {
    throw new CheckoutValidationError("Choose a menu page count from 1 to 50.");
  }
  const additionalPages = Math.max(0, menuPages - MENU_PACKAGE_PRICING.includedPages);
  return {
    pricing_version: "menu-setup-2026-11-19",
    menu_pages: menuPages,
    included_pages: MENU_PACKAGE_PRICING.includedPages,
    included_revisions: 2,
    setup_cents: MENU_PACKAGE_PRICING.setupCents,
    additional_pages: additionalPages,
    additional_page_cents: MENU_PACKAGE_PRICING.additionalPageCents,
    additional_pages_cents: additionalPages * MENU_PACKAGE_PRICING.additionalPageCents,
    hosting_first_year_cents: MENU_PACKAGE_PRICING.hostingFirstYearCents,
    total_cents: MENU_PACKAGE_PRICING.setupCents + MENU_PACKAGE_PRICING.hostingFirstYearCents + additionalPages * MENU_PACKAGE_PRICING.additionalPageCents,
    currency: "USD",
    hosting_renewal_cents: 0,
    hosting_renewal_automatic: false
  };
}

// autoTax: the session has Stripe automatic tax on (a taxed item is in the cart). Stripe then requires a tax behavior on
// EVERY line item, so untaxed items are sent inline and marked non-taxable (txcd_00000000) instead of being skipped.
// Your Website as a full site (Dec 8, 2026): the extra pages ride on the same line, so the name says how many.
const siteName = (item) => {
  const n = Number(item.extraMetadata?.extra_pages || 0);
  return n > 0 ? `${item.offerName}, full site (+${n} extra page${n === 1 ? "" : "s"} at $50)` : item.offerName;
};
function appendCheckoutLineItem(params, item, index, environment, { autoTax = false } = {}) {
  const prefix = `line_items[${index}]`;
  if (item.menuPackage || item.inlinePrice || environment === "sandbox" || autoTax) {
    params.append(`${prefix}[price_data][currency]`, item.currency.toLowerCase());
    params.append(`${prefix}[price_data][unit_amount]`, String(item.priceCents));
    params.append(`${prefix}[price_data][product_data][name]`, item.menuPackage
      ? `${item.offerName} — ${item.menuPackage.menu_pages} menu pages, setup`
      : item.ninoDesign ? `Nino Battaglia design: ${item.offerName}${item.extraMetadata?.design_pages ? ` (${item.extraMetadata.design_pages} pages)` : ""}`
      : item.domain ? `${siteName(item)} + ${item.domain.name} domain (first year)`
      : item.holiday ? `${item.offerName}: ${OCCASION_NAMES[item.holiday.occasion]}`
      : siteName(item));
    if (item.taxCode) {
      params.append(`${prefix}[price_data][tax_behavior]`, "exclusive");
      params.append(`${prefix}[price_data][product_data][tax_code]`, item.taxCode);
    } else if (autoTax) {
      params.append(`${prefix}[price_data][tax_behavior]`, "exclusive");
      params.append(`${prefix}[price_data][product_data][tax_code]`, "txcd_00000000");
    }
    if (item.ninoDesign) {
      params.append(`${prefix}[price_data][product_data][description]`, "Designed by Nino Battaglia's studio. After payment you'll get a short brief form; you see the result before it's final.");
    }
    if (item.domain) {
      params.append(`${prefix}[price_data][product_data][description]`, `Includes ${item.domain.name} for one year (${(item.domain.price_cents / 100).toFixed(2)} USD), registered in your name and managed by Menu-made. We email you before it renews (${(item.domain.renewal_cents / 100).toFixed(2)} USD a year); nothing renews without your OK.`);
    }
    if (item.holiday) {
      params.append(`${prefix}[price_data][product_data][description]`, `Your ${OCCASION_NAMES[item.holiday.occasion]} menu online with its own link and QR code, a print-ready PDF and a table tent, live through ${item.holiday.ends_on}. Up to ${HOLIDAY_PRICING.includedPages} pages; $20 per extra page. You approve it before it goes live. No hosting fee; nothing renews.${item.holiday.both_other ? ` Includes your ${OCCASION_NAMES[item.holiday.both_other]} menu too: we email you a link to send it when it's ready.` : item.holiday.prepaid ? " Already covered by your order for both holidays." : ""}`);
    }
    if (item.menuPackage) {
      params.append(`${prefix}[price_data][product_data][description]`, "Includes up to 3 pages and two revisions; $20 per additional page. Your MΞNU plan keeps the menu online.");
    }
  } else {
    params.append(`${prefix}[price]`, item.stripePriceId);
  }
  params.append(`${prefix}[quantity]`, String(item.quantity));
}

// Holiday Menu: the holiday preview it was made from (its occasion and chosen design), on sale until the holiday,
// $30 instead of $59 when the same email already bought one this season.
async function holidayItem(env, checkoutOptions, now = Date.now(), environment = null) {
  const token = String(checkoutOptions.holiday_preview || "").toLowerCase();
  if (!/^[a-f0-9]{36}$/.test(token) || !env.DB) throw new CheckoutValidationError("Make your holiday menu in the holiday menu generator first: menu-made.com/holiday-menu");
  const row = await env.DB.prepare(`SELECT status, occasion, design FROM menu_previews WHERE token = ?`).bind(token).first();
  if (row?.status !== "READY" || !isOccasion(row.occasion)) throw new CheckoutValidationError("That holiday menu preview wasn't found. Make a new one at menu-made.com/holiday-menu");
  if (!holidayOnSale(row.occasion, now)) throw new CheckoutValidationError(`${OCCASION_NAMES[row.occasion]} menus are finished for this year.`, 410);
  const email = checkoutOptions?.customer?.email || checkoutOptions?.email;
  return { occasion: row.occasion, ends_on: holidayEndsOn(row.occasion, now), preview: token, design: row.design || null, pages: HOLIDAY_PRICING.includedPages, ...(await holidayQuote(env, email, row.occasion, { both: checkoutOptions.holiday_both === true, now, environment })) };
}

async function normalizeCheckoutItems(itemsInput, env, checkoutOptions = {}, { requirePublic = true, now = Date.now(), environment = null } = {}) {
  const normalizedItems = [];
  let menuSelected = false;
  let holidaySelected = false;
  for (const item of itemsInput) {
    const identifier = item?.offer_id || item?.code || item?.slug || item?.key;
    if (!identifier) {
      continue;
    }
    const catalogRow = await resolveActiveOffer(
      identifier,
      env,
      { requirePublic }
    );
    if (!catalogRow) {
      continue;
    }
    let quantity = Number(item?.qty) > 0 ? Math.floor(
      Number(item.qty)
    ) : 1;
    const isMenu = String(catalogRow.offer_code).toUpperCase() === "ONLINE_MENU_QR";
    let holiday = null;
    if (String(catalogRow.offer_code).toUpperCase() === "HOLIDAY_MENU") {
      if (holidaySelected || (item.qty !== undefined && item.qty !== 1)) throw new CheckoutValidationError("One holiday menu per order. Each holiday menu has its own checkout.");
      holidaySelected = true;
      if (Number(catalogRow.price_cents) !== HOLIDAY_PRICING.firstCents) throw new CheckoutValidationError("Holiday Menu pricing is being updated. Please try again later.", 503);
      holiday = await holidayItem(env, checkoutOptions, now, environment);
      quantity = 1;
    }
    let menuPackage;
    // Nino design services (stage 10) are charged with inline prices on the menu-made account (no Stripe price IDs).
    const ninoDesign = productForCode(catalogRow.offer_code);
    let ninoPrice = null;
    let ninoMetadata = null;
    if (ninoDesign) {
      if (item.qty !== undefined && item.qty !== 1) throw new CheckoutValidationError("One of each design service per order.");
      quantity = 1;
      ninoPrice = Number(catalogRow.price_cents);
      if (ninoDesign.code === "NINO_MENU_DESIGN") {
        const quote = quoteMenuDesign(Number(checkoutOptions.design_pages ?? ninoDesign.includedPages));
        if (!quote) throw new CheckoutValidationError(`Choose a page count from 1 to ${ninoDesign.maxPages}.`);
        if (ninoPrice !== ninoDesign.priceCents) throw new CheckoutValidationError("Menu Redesign pricing is being updated. Please try again later.", 503);
        ninoPrice = quote.total_cents;
        ninoMetadata = { design_pages: quote.pages };
      }
    }
    if (isMenu) {
      if (menuSelected || (item.qty !== undefined && item.qty !== 1)) {
        throw new CheckoutValidationError("One menu package per order. Use the page count for additional menu pages.");
      }
      menuSelected = true;
      menuPackage = quoteMenuPackage(checkoutOptions.menu_pages);
      // A catalog change requires a matching quote update, rather than silently
      // advertising one amount and charging another.
      if (Number(catalogRow.price_cents) !== MENU_PACKAGE_PRICING.setupCents || String(catalogRow.currency).toUpperCase() !== "USD") {
        throw new CheckoutValidationError("Menu package pricing is being updated. Please contact us before purchasing.", 503);
      }
      quantity = 1;
    }
    normalizedItems.push({
      key: identifier,
      quantity,
      offerId: catalogRow.offer_id,
      offerCode: catalogRow.offer_code,
      offerName: catalogRow.offer_name,
      offerVersionId: catalogRow.offer_version_id,
      priceCents: menuPackage ? menuPackage.total_cents : holiday ? holiday.price_cents : ninoPrice ?? Number(
        catalogRow.price_cents
      ),
      currency: String(
        catalogRow.currency || "USD"
      ).toUpperCase(),
      stripePriceId: catalogRow.stripe_price_id || null,
      stripeProductId: catalogRow.stripe_product_id || null,
      ...(menuPackage ? { menuPackage } : {}),
      ...(holiday ? { inlinePrice: true, holiday, extraMetadata: { holiday_menu: holiday } } : {}),
      ...(ninoDesign ? { inlinePrice: true, ninoDesign: true, taxCode: ninoDesign.taxCode || null, extraMetadata: { nino_design: true, ...(ninoMetadata || {}) } } : {})
    });
  }
  if (holidaySelected && menuSelected) {
    throw new CheckoutValidationError("Check out the Holiday Menu on its own: each menu needs its own file.");
  }
  if (!menuSelected && checkoutOptions.menu_pages !== undefined) {
    throw new CheckoutValidationError("A menu page count requires an Online Menu + QR package.");
  }
  return normalizedItems;
}

export {
  MENU_PACKAGE_PRICING,
  SETUP_WAIVER,
  setupWaiverOn,
  CheckoutValidationError,
  quoteMenuPackage,
  appendCheckoutLineItem,
  normalizeCheckoutItems
};
