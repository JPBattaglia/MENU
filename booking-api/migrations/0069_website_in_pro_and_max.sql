-- A hosted website in MΞNU Pro and Max (owner, Dec 29, 2026: yes to the draft plans page).
--   MΞNU Plus  $19.99/mo  now also: up to five more languages and QR table tents
--   MΞNU Pro   $39/mo     now also: the website hosted by us (entitlement WEBSITE_CARE); hours, phone and address sent in
--   MΞNU Max   $79/mo     now also: the website and any change to it, within 1 business day
--   Your Website $299 once: included with yearly Pro and Max (checkout.js), charged with monthly ones, or files only
--   Website Care $49/mo comes off sale (is_public 0); a subscription on it keeps working and mapping.
-- No price changes, so the Stripe prices stay as they are. Safe to apply twice.
UPDATE offer_versions SET scope_json = '{"kind":"PLAN","plan":"MENU_PRO","includes":["MENU_PLUS","MENU_PRO","WEBSITE_CARE"]}'
  WHERE id IN ('offerv1_menu_pro', 'offerv2_menu_pro');
UPDATE offer_versions SET scope_json = '{"kind":"BUNDLE","plan":"BUNDLE_PREMIUM","includes":["MENU_PLUS","MENU_PRO","MENU_CARE","GOOGLE_PROFILE_CARE","REVIEW_REPLIES","ACCESSIBILITY_MONITORING","WEBSITE_CARE"]}'
  WHERE id IN ('offerv1_bundle_premium', 'offerv2_bundle_premium');
UPDATE offers SET updated_at = '2026-12-30T08:00:00.000Z',
    description = 'MΞNU Plus: your online menu in any design and up to five more languages, with its link and QR code, the print menu, QR table tents and TV menu',
    short_description = 'Your menu online in any design and up to five more languages, its QR code, the print menu, table tents and TV menu'
  WHERE code = 'MENU_PLUS';
UPDATE offers SET updated_at = '2026-12-30T08:00:00.000Z',
    description = 'MΞNU Pro: everything in Plus, your website hosted on your own domain, and a tri-fold to-go menu',
    short_description = 'Everything in Plus, plus your whole website, hosted on your own domain, and a tri-fold to-go menu'
  WHERE code = 'MENU_PRO';
UPDATE offers SET updated_at = '2026-12-30T08:00:00.000Z',
    description = 'Everything in MΞNU Pro, and we run it for you: your menu and website changes within 1 business day, your Google profile kept current, replies to your reviews, accessibility checks of your website',
    short_description = 'Everything in Pro, and we run it for you: menu and website changes, Google profile, review replies'
  WHERE code = 'BUNDLE_PREMIUM';
UPDATE offers SET is_public = 0, updated_at = '2026-12-30T08:00:00.000Z' WHERE code = 'WEBSITE_CARE';
