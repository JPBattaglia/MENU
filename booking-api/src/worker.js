import { handleRepCheck, handleRepOpen } from "./marketing/rep-link.js";
import { handleAdminQueue } from "./admin/queue.js";
import { handleCompConfirm, handleCompStart, handleFreeConfirm, handleFreeStart } from "./marketing/free-menu.js";
import { handleMenuLink } from "./marketing/menu-link.js";
import { handlePreviewCreate, handlePreviewView, handlePreviewState, handlePreviewLogo, handlePreviewHandoff, handlePreviewCustomize, handlePreviewChoose, handleRepLink, handlePreviewShowcase, runPreviewReminders } from "./marketing/public-preview.js";
import { handleSiteForm } from "./producers/site-files/site-form.js";
import { handleDomainLookup } from "./producers/website/registrar.js";
import { handleDomainTestBuy, runDomainPurchases } from "./producers/website/domain-purchase.js";
import { handleDomainRenewDone, handleDomainRenewPay, runDomainRenewals } from "./producers/website/domain-renewal.js";
import { handleWebsitePreviewText, handleWebsitePreviewCreate, handleWebsitePreviewView, handleWebsitePreviewState, handleWebsitePreviewHandoff, handleWebsitePreviewCustomize, handleWebsitePreviewFullSite, handleWebsitePreviewPhoto, handleWebsitePreviewImage, handleProspectSiteDemo, runWebsitePreviewReminders, rebuildProspectSites } from "./marketing/website-preview.js";
import { handleOrderCancel } from "./account/cancel.js";
import { handleBuyerRevision } from "./approvals/buyer-revision.js";
import { handleApprovalRequest, handleBatchApprovalRequest, handleApprovalPreview } from "./approvals/approvals.js";
import { handleHappyDonutForm } from "./client-forms/happy-donut.js";
import { handleMemoryList, handleMemoryPhoto, handleMemoryReview, handleMemorySubmit } from "./memorial/wall.js";
import { handleMemorialMessage } from "./memorial/message.js";
import { mmBookingEnvironment, mmBookingHandler } from "./booking/booking.js";
import { handleCallAnswer, handleCallInvite, handleCallRequest, handleCallTimes } from "./booking/calls.js";
import { getPublicOffers, getSiteCatalog } from "./checkout/catalog.js";
import { recordFunnelEvent } from "./checkout/funnel.js";
import { handleCheckoutResume, maybeFollowUpAbandonedCheckouts } from "./checkout/abandoned.js";
import { handleMenuHostingRenewal } from "./producers/menu-qr/hosting-renewal.js";
import { handleSample } from "./delivery/samples.js";
import { advanceAbandonedCheckoutSelfTests } from "./selftest/abandoned-checkout-selftest.js";
import { advanceMenuHostingSelfTests } from "./selftest/menu-hosting-selftest.js";
import { CheckoutValidationError, quoteMenuPackage } from "./checkout/quote.js";
import { createCheckoutSession, createCheckoutSessionTest } from "./checkout/session.js";
import { handleOwnerSandboxLink, sandboxPassFromBody } from "./lib/owner-sandbox.js";
import { handleClientQuote } from "./checkout/client-quotes.js";
import { handleStripeWebhook } from "./checkout/webhook.js";
import { siteHostAction } from "./producers/website/hosts.js";
import { handleSiteCareRequest } from "./producers/website-care/intake.js";
import { runSiteHealthPass } from "./producers/website-care/health.js";
import { handleSiteIntake } from "./producers/website/intake.js";
import { handleSiteFilesOwn } from "./producers/site-files/own.js";
import { alertStaleRenders, handleRenderJobs, nudgeWaitingRenders } from "./producers/social-posts/render-jobs.js";
import { handleLiveSite, handleSitePreview } from "./producers/website/serve.js";
import { appOnlyRedirect, handleAppPreview, handleLiveApp } from "./producers/guest-app/serve.js";
import { handleAppIntake } from "./producers/guest-app/intake.js";
import { handleAppUpdate } from "./producers/guest-app/update.js";
import { handleAppCounter, handleAppPush, sendQueuedPushes } from "./producers/guest-app/engage.js";
import { handleNativePushJobs, nudgeNativePushes, sendAndroidPushes } from "./store-app/native-push.js";
import { handleGoogleKeys } from "./store-app/google-keys.js";
import { handleSwitches } from "./lib/switches.js";
import { dailyCoverageReport, handleCoverage } from "./selftest/coverage.js";
import { handleSiteCheckResult } from "./selftest/site-check.js";
import { handleD1Usage } from "./selftest/d1-usage.js";
import { handleProspects, handleProspectBatch, handleProspectStatus, handleProspectRelease, handleProspectLookup, handleSendPlan } from "./marketing/prospects.js";
import { handleProspectDemo, handleMenuPreview, upgradeProspectMenus, handleProspectFollowups } from "./marketing/demo-menu.js";
import { handleHolidayOutreach } from "./marketing/holiday-outreach.js";
import { handleWeeklyNumbers } from "./marketing/weekly-numbers.js";
import { handleMenuStatsOff, handleStatsPhoneConfirm, runWeeklyMenuStats } from "./marketing/menu-stats.js";
import { runMonthlyReport } from "./marketing/monthly-report.js";
import { kickProspectJobs } from "./marketing/prospect-kick.js";
import { countingDb, saveTickCount } from "./lib/query-count.js";
import { advanceMoneyPathsSelfTests } from "./selftest/money-paths.js";
import { advanceEmailHealthSelfTests } from "./selftest/email-health.js";
import { advanceStoreApps, handleStoreAppDone } from "./store-app/store-flow.js";
import { ensureOwnStoreApps, sendOwnAppPushLinks } from "./store-app/own-apps.js";
import { handleOwnerNotify } from "./store-app/owner-notify.js";
import { advanceGuestAppPushSelfTests } from "./selftest/guest-app-push-selftest.js";
import { advanceStoreAppSelfTests } from "./selftest/store-app-selftest.js";
import { customHostSlug, runDomainWatch } from "./producers/website/domains.js";
import { handlePlanSettings } from "./subscriptions/settings.js";
import { handleMenuCareRequest } from "./producers/menu-care/intake.js";
import { handleDeliveryDownload, handleHostedMenu, handleHostedMenuPdf, handleHostedMenuQr, handleHostedMenuTv } from "./delivery/delivery.js";
import { handleExtraPagesDone, handleExtraPagesPay } from "./producers/menu-qr/page-billing.js";
import { advanceSelfTests } from "./selftest/menu-qr-selftest.js";
import { advanceWebsiteTrialSelfTests } from "./selftest/website-trial-selftest.js";
import { advanceDomainSetupSelfTests } from "./selftest/domain-setup-selftest.js";
import { advanceSandboxCancels } from "./admin/sandbox-cancel.js";
import { advanceAccountSelfTests } from "./selftest/account-selftest.js";
import { advanceMenuCareSelfTests } from "./selftest/menu-care-selftest.js";
import { advanceConversionSelfTests } from "./selftest/conversion-selftest.js";
import { advanceWebsiteCareSelfTests } from "./selftest/website-care-selftest.js";
import { advanceSiteFilesSelfTests } from "./selftest/site-files-selftest.js";
import { advanceHolidayMenuSelfTests } from "./selftest/holiday-menu-selftest.js";
import { advanceMenuPlanSelfTests } from "./selftest/menu-plan-selftest.js";
import { advanceFreeMenuSelfTests } from "./selftest/free-menu-selftest.js";
import { advanceWebsiteSelfTests } from "./selftest/website-selftest.js";
import { advanceGuestAppSelfTests } from "./selftest/guest-app-selftest.js";
import { advanceGoogleSelfTests } from "./selftest/google-selftest.js";
import { advanceReviewRepliesSelfTests } from "./selftest/review-replies-selftest.js";
import { advanceGoogleCareSelfTests } from "./selftest/google-care-selftest.js";
import { advanceGoogleVisibilitySelfTests } from "./selftest/google-visibility-selftest.js";
import { advanceStage5ExitTests } from "./selftest/stage5-exit-selftest.js";
import { handleGoogleMedia, handlePhotoLibrary } from "./producers/google-care/library.js";
import { handleGoogleCallback, handleGoogleConnect, handleGoogleLocation } from "./google/connect.js";
import { handleStoreKeys } from "./store-app/keys.js";
import { handleRestaurantKeys } from "./store-app/restaurant-keys.js";
import { handleMenuDesign, handleMenuEditor, handleMenuLanguages, handleMenuPlus, handleMenuTranslations } from "./account/menu-editor.js";
import { advanceStoreBuilds, holidayIconRebuilds, scheduleYearlyRebuilds, handleBuildConfig, handleBuildResult, handleRebuild } from "./store-app/store-build.js";
import { advanceStoreListings, handleListingImage, handleListingImageView, handleListingPage } from "./store-app/store-listing.js";
import { handleAndroidBundle, handleAndroidKey, handleAndroidPushTest, handleBuildCredentials, handleBundleDownload } from "./store-app/build-credentials.js";
import { advanceAccessibilitySelfTests } from "./selftest/accessibility-selftest.js";
import { advanceSocialPostsSelfTests } from "./selftest/social-posts-selftest.js";
import { advanceRoutingSelfTests } from "./selftest/routing-selftest.js";
import { advanceSubscriptionSelfTests } from "./selftest/subscription-selftest.js";
import { runDailySubscriptionPass } from "./subscriptions/daily.js";
import { handleBillingPortal } from "./subscriptions/portal.js";
import { handlePlanRestart } from "./subscriptions/cancel-notice.js";
import { databaseHealthCheck } from "./lib/db.js";
import { corsHeaders, jsonResponse } from "./lib/http.js";
import { startProductionNow } from "./onboarding/extras.js";
import { getOnboarding, saveOnboarding } from "./onboarding/onboarding.js";
import { uploadOnboardingAsset } from "./onboarding/uploads.js";
import { runNextProductionStep, runScheduledProduction } from "./workflows/runner.js";
import { handleMe, handleOpen, handleSignIn, handleSignOut } from "./account/account.js";
import { handleDesignBrief, remindDesignBriefs } from "./producers/nino-design/brief.js";
import { alertStaleHandLogos, handleNinoLogoUpload } from "./producers/nino-design/hand-logo.js";
import { handlePostPhoto } from "./producers/shared/post-photos.js";
import { emailMerchTracking, handleMerchCheckout, handleMerchLogo, handleMerchLogoUpload, handleMerchProducts, handleMerchQuote, handleMerchUpload } from "./producers/staff-merch/order.js";
import { advanceNinoDesignSelfTests } from "./selftest/nino-design-selftest.js";
import { advanceStaffMerchSelfTests } from "./selftest/staff-merch-selftest.js";
import { handleOwnerOutputs, runOwnerOutputsLink } from "./admin/outputs.js";
import { announceNinoDrops, handleHybridContent, handleAppStoreLinks } from "./store-app/hybrid.js";
import { withNoSetupWords } from "./store-app/no-setup-words.js";

var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/admin/queue" && (request.method === "GET" || request.method === "POST")) {
      return handleAdminQueue(request, env);
    }
    if (url.pathname === "/api/owner/outputs" && request.method === "GET") return handleOwnerOutputs(request, env);
    // Contact form of the owner's memorial site for his father (battagliatony.com).
    if (url.pathname === "/api/memorial/message" && request.method === "POST") return handleMemorialMessage(request, env);
    // Its memory wall: visitors' memories, approved by the owner from an email link.
    if (url.pathname === "/api/memorial/memory" && request.method === "POST") return handleMemorySubmit(request, env);
    if (url.pathname === "/api/memorial/memories" && request.method === "GET") return handleMemoryList(request, env);
    const memoryMatch = url.pathname.match(/^\/api\/memorial\/(memory|photo)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
    if (memoryMatch && memoryMatch[1] === "memory" && (request.method === "GET" || request.method === "POST")) return handleMemoryReview(request, env, memoryMatch[2]);
    if (memoryMatch && memoryMatch[1] === "photo" && request.method === "GET") return handleMemoryPhoto(request, env, memoryMatch[2]);
    // Contact form of My Happy Donut's site (myhappydonut.com).
    if (url.pathname === "/api/client-form/happy-donut" && request.method === "POST") return handleHappyDonutForm(request, env);
    // The 15-minute call calendar on the Contact page.
    if (url.pathname === "/api/calls/times" && request.method === "GET") return handleCallTimes(request, env);
    if (url.pathname === "/api/calls" && request.method === "POST") return handleCallRequest(request, env, ctx);
    const callMatch = url.pathname.match(/^\/api\/calls\/([0-9a-f-]{36})(\/invite\.ics)?$/i);
    if (callMatch && callMatch[2] && request.method === "GET") return handleCallInvite(request, env, callMatch[1].toLowerCase());
    if (callMatch && !callMatch[2] && (request.method === "GET" || request.method === "POST")) return handleCallAnswer(request, env, callMatch[1].toLowerCase());
    const postPhotoMatch = url.pathname.match(/^\/api\/post-photo\/([0-9a-f-]{36})$/i);
    if (postPhotoMatch && request.method === "GET") return handlePostPhoto(request, env, postPhotoMatch[1].toLowerCase());
    const ninoLogoMatch = url.pathname.match(/^\/api\/nino-logo\/([0-9a-f-]{36})$/i);
    if (ninoLogoMatch && (request.method === "GET" || request.method === "POST")) return handleNinoLogoUpload(request, env, ninoLogoMatch[1].toLowerCase());
    const batchMatch = url.pathname.match(/^\/api\/approvals\/batch\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (batchMatch && (request.method === "GET" || request.method === "POST")) {
      return handleBatchApprovalRequest(request, env, ctx, batchMatch[1].toLowerCase());
    }
    const approvalPreview = url.pathname.match(/^\/api\/approval-preview\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(print\.pdf|tri-fold\.pdf|table-tent\.pdf|tv)$/i);
    if (approvalPreview && request.method === "GET") return handleApprovalPreview(request, env, approvalPreview[1], approvalPreview[2].toLowerCase());
    const approvalMatch = url.pathname.match(/^\/api\/approvals\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (approvalMatch && (request.method === "GET" || request.method === "POST")) {
      return handleApprovalRequest(request, env, ctx, approvalMatch[1].toLowerCase());
    }
    const googleConnectMatch = url.pathname.match(/^\/api\/google\/connect\/(owner|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (googleConnectMatch && (request.method === "GET" || request.method === "POST")) {
      return handleGoogleConnect(request, env, googleConnectMatch[1].toLowerCase());
    }
    // Stage 11 part 2: the owner hands over Apple keys (emailed one-hour link, keys checked with Apple, stored sealed).
    if (url.pathname === "/api/store-build/credentials" && request.method === "GET") return handleBuildCredentials(request, env);
    if (url.pathname === "/api/store-build/config" && request.method === "GET") return handleBuildConfig(request, env);
    if (url.pathname === "/api/store-build/result" && request.method === "POST") return handleBuildResult(request, env);
    if (url.pathname === "/api/store-build/listing" && request.method === "POST") return handleListingImage(request, env);
    const listingMatch = url.pathname.match(/^\/api\/store-app\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/listing(?:\/([a-z0-9-]{1,20})\.png)?$/i);
    if (listingMatch && listingMatch[2] && request.method === "GET") return handleListingImageView(request, env, listingMatch[1].toLowerCase(), listingMatch[2]);
    if (listingMatch && !listingMatch[2] && (request.method === "GET" || request.method === "POST")) return handleListingPage(request, env, listingMatch[1].toLowerCase());
    if (url.pathname === "/api/store-build/android-key" && request.method === "POST") return handleAndroidKey(request, env);
    if (url.pathname === "/api/store-build/android-push-test" && request.method === "POST") return handleAndroidPushTest(request, env);
    if (url.pathname === "/api/store-build/android-bundle" && request.method === "POST") return handleAndroidBundle(request, env);
    const bundleMatch = url.pathname.match(/^\/api\/store-build\/bundle\/(\d{1,9})$/);
    if (bundleMatch && request.method === "GET") return handleBundleDownload(request, env, bundleMatch[1]);
    if (url.pathname === "/api/owner/notify" && (request.method === "GET" || request.method === "POST")) return handleOwnerNotify(request, env);
    // Owner stats (stage 15, Nov 17, 2026): stop the weekly menu emails; confirm a phone for the weekly push.
    if (url.pathname === "/api/menu-stats/off" && (request.method === "GET" || request.method === "POST")) return handleMenuStatsOff(request, env);
    if (url.pathname === "/api/menu-stats/phone" && (request.method === "GET" || request.method === "POST")) return handleStatsPhoneConfirm(request, env);
    if (url.pathname === "/api/store-keys/owner" && (request.method === "GET" || request.method === "POST")) return handleStoreKeys(request, env);
    if (url.pathname === "/api/store-keys/google" && (request.method === "GET" || request.method === "POST")) return handleGoogleKeys(request, env);
    const restaurantKeysMatch = url.pathname.match(/^\/api\/store-keys\/app\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (restaurantKeysMatch && (request.method === "GET" || request.method === "POST")) return handleRestaurantKeys(request, env, restaurantKeysMatch[1].toLowerCase());
    if (url.pathname === "/api/switches" && (request.method === "GET" || request.method === "POST")) return handleSwitches(request, env);
    if (url.pathname === "/api/system/coverage" && (request.method === "GET" || request.method === "POST")) return handleCoverage(request, env);
    if (url.pathname === "/api/system/site-check" && request.method === "POST") return handleSiteCheckResult(request, env);
    if (url.pathname === "/api/system/d1-usage" && request.method === "POST") return handleD1Usage(request, env);
    if (url.pathname === "/api/system/prospects" && request.method === "POST") return handleProspects(request, env);
    if (url.pathname === "/api/system/prospects/batch" && request.method === "POST") return handleProspectBatch(request, env);
    if (url.pathname === "/api/system/prospects/status" && request.method === "POST") return handleProspectStatus(request, env);
    if (url.pathname === "/api/system/prospects/lookup" && request.method === "POST") return handleProspectLookup(request, env);
    if (url.pathname === "/api/system/prospects/send-plan" && request.method === "POST") return handleSendPlan(request, env);
    // Marketing plan v4: private phone-menu previews for prospect emails, and the day-3 follow-up list.
    if (url.pathname === "/api/system/prospects/demo" && request.method === "POST") return handleProspectDemo(request, env);
    if (url.pathname === "/api/system/prospects/release" && request.method === "POST") return handleProspectRelease(request, env);
    if (url.pathname === "/api/system/prospects/followups" && request.method === "POST") return handleProspectFollowups(request, env);
    if (url.pathname === "/api/system/prospects/holiday" && request.method === "POST") return handleHolidayOutreach(request, env);
    if (url.pathname === "/api/system/weekly-numbers" && request.method === "POST") return handleWeeklyNumbers(request, env);
    const revisionMatch = url.pathname.match(/^\/api\/revision\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (revisionMatch && (request.method === "GET" || request.method === "POST")) return handleBuyerRevision(request, env, revisionMatch[1].toLowerCase());
    const cancelMatch = url.pathname.match(/^\/api\/order\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/cancel$/i);
    if (cancelMatch && (request.method === "GET" || request.method === "POST")) return handleOrderCancel(request, env, cancelMatch[1].toLowerCase());
    // Free Website Package previews (owner, Nov 5, 2026).
    const siteForm = url.pathname.match(/^\/api\/site-form\/([A-Za-z0-9._%-]{20,1200})$/);
    if (siteForm) return handleSiteForm(request, env, siteForm[1]);
    // Domain purchase at checkout (owner, Nov 7, 2026): search and live check through Cloudflare Registrar.
    if (url.pathname === "/api/domains" && request.method === "GET") return handleDomainLookup(request, env);
    if (url.pathname === "/api/website-preview/create" && (request.method === "POST" || request.method === "OPTIONS")) return handleWebsitePreviewCreate(request, env);
    const ownSite = url.pathname.match(/^\/api\/website-preview\/customize\/([a-f0-9]{36})$/);
    if (ownSite && (request.method === "POST" || request.method === "OPTIONS")) return handleWebsitePreviewCustomize(request, env, ownSite[1]);
    const fullSite = url.pathname.match(/^\/api\/website-preview\/fullsite\/([a-f0-9]{36})$/);
    if (fullSite && (request.method === "POST" || request.method === "OPTIONS")) return handleWebsitePreviewFullSite(request, env, fullSite[1]);
    const siteText = url.pathname.match(/^\/api\/website-preview\/text\/([a-f0-9]{36})$/);
    if (siteText && (request.method === "POST" || request.method === "OPTIONS")) return handleWebsitePreviewText(request, env, siteText[1]);
    const sitePhoto = url.pathname.match(/^\/api\/website-preview\/photo\/([a-f0-9]{36})$/);
    if (sitePhoto && (request.method === "POST" || request.method === "OPTIONS")) return handleWebsitePreviewPhoto(request, env, sitePhoto[1]);
    // The Menu-made app's generator screens read what to draw from these (marketing/framed.js).
    const siteState = url.pathname.match(/^\/api\/website-preview\/state\/([a-f0-9]{36})$/);
    if (siteState && (request.method === "GET" || request.method === "OPTIONS")) return handleWebsitePreviewState(request, env, siteState[1]);
    const menuState = url.pathname.match(/^\/api\/menu-preview\/state\/([a-f0-9]{36})$/);
    if (menuState && (request.method === "GET" || request.method === "OPTIONS")) return handlePreviewState(request, env, menuState[1]);
    const menuLogo = url.pathname.match(/^\/api\/menu-preview\/logo\/([a-f0-9]{36})$/);
    if (menuLogo && request.method === "GET") return handlePreviewLogo(env, menuLogo[1]);
    const ownImage = url.pathname.match(/^\/api\/website-preview\/view\/([a-f0-9]{36})\/d\/[a-z]+\/img\/([a-z0-9-]+\.[a-z]+)$/);
    if (ownImage && (request.method === "GET" || request.method === "HEAD")) return handleWebsitePreviewImage(env, ownImage[1], ownImage[2]);
    const sitePreview = url.pathname.match(/^\/api\/website-preview\/(view|handoff)\/([a-f0-9]{36})(?:\/((?:d\/[a-z]+\/|d\/)?(?:[a-z]+|p-[a-z0-9][a-z0-9-]{0,39})\.html))?$/);
    if (sitePreview && (request.method === "GET" || request.method === "HEAD")) {
      return sitePreview[1] === "view" ? handleWebsitePreviewView(request, env, sitePreview[2], sitePreview[3] || "index.html") : handleWebsitePreviewHandoff(env, sitePreview[2]);
    }
    if (url.pathname === "/api/system/prospects/site-demo" && request.method === "POST") return handleProspectSiteDemo(request, env);
    if (url.pathname === "/api/menu-preview/rep" && request.method === "GET") return handleRepOpen(request, env);
    if (url.pathname === "/api/menu-preview/rep-check" && request.method === "POST") return handleRepCheck(request, env);
    if (url.pathname === "/api/menu-preview/rep-link" && (request.method === "GET" || request.method === "POST")) return handleRepLink(request, env);
    if (url.pathname === "/api/menu-preview/link" && (request.method === "POST" || request.method === "OPTIONS")) return handleMenuLink(request, env);
    if (url.pathname === "/api/menu-preview/create" && (request.method === "POST" || request.method === "OPTIONS")) return handlePreviewCreate(request, env);
    const publicPreview = url.pathname.match(/^\/api\/menu-preview\/(view|handoff)\/([a-f0-9]{36})(?:\/([a-z]{2,20}))?$/);
    if (publicPreview && (request.method === "GET" || request.method === "HEAD") && (publicPreview[1] === "view" || !publicPreview[3])) {
      return publicPreview[1] === "view" ? handlePreviewView(request, env, publicPreview[2], { design: publicPreview[3] || null }) : handlePreviewHandoff(env, publicPreview[2]);
    }
    // Rep showcase (Nov 19, 2026): every format of a rep-mode preview, shown on the spot during a visit.
    const showcase = url.pathname.match(/^\/api\/menu-preview\/showcase\/([a-f0-9]{36})\/([a-z]{2,20})(?:\/([a-z]{2,10}))?$/);
    if (showcase && request.method === "GET") return handlePreviewShowcase(request, env, showcase[1], showcase[2], showcase[3] || null);
    // Menu generator (Nov 7, 2026): Customize rebuilds every design; "Make it live" saves the design, then checkout.
    const menuCustomize = url.pathname.match(/^\/api\/menu-preview\/customize\/([a-f0-9]{36})$/);
    if (menuCustomize && (request.method === "POST" || request.method === "OPTIONS")) return handlePreviewCustomize(request, env, menuCustomize[1]);
    // MΞNU free plan (Nov 14, 2026): "Start free" emails a confirm link; the confirm page makes the menu live.
    const menuFree = url.pathname.match(/^\/api\/menu-preview\/free\/([a-f0-9]{36})$/);
    if (menuFree && (request.method === "POST" || request.method === "OPTIONS")) return handleFreeStart(request, env, menuFree[1]);
    const menuFreeConfirm = url.pathname.match(/^\/api\/menu-free\/confirm\/([a-f0-9]{36})$/);
    if (menuFreeConfirm && (request.method === "GET" || request.method === "POST")) return handleFreeConfirm(request, env, menuFreeConfirm[1]);
    // Owner comp (Nov 21, 2026): an owner-made preview goes live free under the owner's account, via an emailed link.
    const menuComp = url.pathname.match(/^\/api\/menu-preview\/comp\/([a-f0-9]{36})$/);
    if (menuComp && request.method === "POST") return handleCompStart(request, env, menuComp[1]);
    const menuCompConfirm = url.pathname.match(/^\/api\/menu-comp\/confirm\/([a-f0-9]{36})$/);
    if (menuCompConfirm && (request.method === "GET" || request.method === "POST")) return handleCompConfirm(request, env, menuCompConfirm[1]);
    const menuChoose = url.pathname.match(/^\/api\/menu-preview\/choose\/([a-f0-9]{36})\/([a-z]{2,20})$/);
    if (menuChoose && request.method === "GET") return handlePreviewChoose(env, menuChoose[1], menuChoose[2], { request });
    const previewMatch = url.pathname.match(/^\/api\/menu-preview\/([a-f0-9]{36})$/);
    if (previewMatch && (request.method === "GET" || request.method === "HEAD")) return handleMenuPreview(request, env, previewMatch[1]);
    const storeAppDoneMatch = url.pathname.match(/^\/api\/store-app\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/done$/i);
    if (storeAppDoneMatch && (request.method === "GET" || request.method === "POST")) return handleStoreAppDone(request, env, storeAppDoneMatch[1].toLowerCase());
    const storeAppRebuildMatch = url.pathname.match(/^\/api\/store-app\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/rebuild$/i);
    if (storeAppRebuildMatch && (request.method === "GET" || request.method === "POST")) return handleRebuild(request, env, storeAppRebuildMatch[1].toLowerCase());
    // Stage 11 part 2: native push batches for the GitHub sender (.github/workflows/native-push.yml), OIDC only.
    const nativePushMatch = url.pathname.match(/^\/api\/native-push\/(next|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (nativePushMatch && (request.method === "GET" || request.method === "POST")) return handleNativePushJobs(request, env, nativePushMatch[1].toLowerCase());
    if (url.pathname === "/api/google/callback" && request.method === "GET") {
      return handleGoogleCallback(request, env);
    }
    const googleLocationMatch = url.pathname.match(/^\/api\/google\/location\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (googleLocationMatch && request.method === "POST") {
      return handleGoogleLocation(request, env, googleLocationMatch[1].toLowerCase());
    }
    const photoLibraryMatch = url.pathname.match(/^\/api\/photo-library\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (photoLibraryMatch && (request.method === "GET" || request.method === "POST")) {
      return handlePhotoLibrary(request, env, photoLibraryMatch[1].toLowerCase());
    }
    const googleMediaMatch = url.pathname.match(/^\/api\/gmedia\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (googleMediaMatch && (request.method === "GET" || request.method === "HEAD")) {
      return handleGoogleMedia(request, env, googleMediaMatch[1].toLowerCase());
    }
    const hostedMenuMatch = url.pathname.match(/^\/api\/menu\/([a-z0-9-]{1,60})$/);
    if (hostedMenuMatch && request.method === "GET") {
      return handleHostedMenu(request, env, hostedMenuMatch[1]);
    }
    const hostedMenuPdfMatch = url.pathname.match(/^\/api\/menu\/([a-z0-9-]{1,60})\/(print|tri-fold|table-tent)\.pdf$/);
    if (hostedMenuPdfMatch && request.method === "GET") {
      return handleHostedMenuPdf(request, env, hostedMenuPdfMatch[1], `${hostedMenuPdfMatch[2]}.pdf`);
    }
    const hostedMenuQrMatch = url.pathname.match(/^\/api\/menu\/([a-z0-9-]{1,60})\/qr\.(png|pdf)$/);
    if (hostedMenuQrMatch && request.method === "GET") {
      return handleHostedMenuQr(request, env, hostedMenuQrMatch[1], hostedMenuQrMatch[2]);
    }
    const hostedMenuTvMatch = url.pathname.match(/^\/api\/menu\/([a-z0-9-]{1,60})\/tv$/);
    if (hostedMenuTvMatch && request.method === "GET") {
      return handleHostedMenuTv(request, env, hostedMenuTvMatch[1]);
    }
    const careMatch = url.pathname.match(/^\/api\/menu-care\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,64})$/i);
    if (careMatch && (request.method === "GET" || request.method === "POST")) {
      return handleMenuCareRequest(request, env, careMatch[1]);
    }
    const settingsMatch = url.pathname.match(/^\/api\/plan-settings\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (settingsMatch && (request.method === "GET" || request.method === "POST")) {
      return handlePlanSettings(request, env, settingsMatch[1].toLowerCase());
    }
    const siteCareMatch = url.pathname.match(/^\/api\/site-care\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,64})$/i);
    if (siteCareMatch && (request.method === "GET" || request.method === "POST")) {
      return handleSiteCareRequest(request, env, siteCareMatch[1]);
    }
    const renderJobMatch = url.pathname.match(/^\/api\/render-jobs\/(next|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (renderJobMatch && (request.method === "GET" || (request.method === "POST" && renderJobMatch[1] !== "next"))) {
      return handleRenderJobs(request, env, renderJobMatch[1].toLowerCase());
    }
    const siteOwnMatch = url.pathname.match(/^\/api\/site-files\/own\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (siteOwnMatch && (request.method === "GET" || request.method === "POST")) return handleSiteFilesOwn(request, env, siteOwnMatch[1].toLowerCase());
    const siteIntakeMatch = url.pathname.match(/^\/api\/site-intake\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (siteIntakeMatch && (request.method === "GET" || request.method === "POST")) {
      return handleSiteIntake(request, env, siteIntakeMatch[1].toLowerCase());
    }
    const sitePreviewMatch = url.pathname.match(/^\/api\/site-preview\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([A-Za-z0-9_.-]{20,900})\/?(.*)$/i);
    if (sitePreviewMatch && (request.method === "GET" || request.method === "HEAD")) {
      return handleSitePreview(request, env, sitePreviewMatch[1].toLowerCase(), sitePreviewMatch[2], sitePreviewMatch[3]);
    }
    const appIntakeMatch = url.pathname.match(/^\/api\/app-intake\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (appIntakeMatch && (request.method === "GET" || request.method === "POST")) {
      return handleAppIntake(request, env, appIntakeMatch[1].toLowerCase());
    }
    const appUpdateMatch = url.pathname.match(/^\/api\/app-update\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (appUpdateMatch && (request.method === "GET" || request.method === "POST")) {
      return handleAppUpdate(request, env, appUpdateMatch[1].toLowerCase());
    }
    const appPushMatch = url.pathname.match(/^\/api\/app-push\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (appPushMatch && (request.method === "GET" || request.method === "POST")) {
      return handleAppPush(request, env, appPushMatch[1].toLowerCase());
    }
    const appCounterMatch = url.pathname.match(/^\/api\/app-counter\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (appCounterMatch && request.method === "GET") {
      return handleAppCounter(request, env, appCounterMatch[1].toLowerCase());
    }
    const appPreviewMatch = url.pathname.match(/^\/api\/app-preview\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([A-Za-z0-9_.-]{20,900})\/?(.*)$/i);
    if (appPreviewMatch && (request.method === "GET" || request.method === "HEAD")) {
      return handleAppPreview(request, env, appPreviewMatch[1].toLowerCase(), appPreviewMatch[2], appPreviewMatch[3]);
    }
    const liveSiteMatch = url.pathname.match(/^\/api\/site\/([a-z0-9][a-z0-9-]{1,28}[a-z0-9])\/?(.*)$/);
    if (liveSiteMatch && methodAllowed(request, liveSiteMatch[2])) {
      return serveSlug(request, env, liveSiteMatch[1], liveSiteMatch[2]);
    }
    const domainTestBuy = url.pathname.match(/^\/api\/domain-test-buy\/([a-z0-9.-]{3,253})$/);
    if (domainTestBuy && (request.method === "GET" || request.method === "POST")) return handleDomainTestBuy(request, env, domainTestBuy[1]);
    const domainRenewMatch = url.pathname.match(/^\/api\/domain-renew\/([a-z0-9.-]{3,253})(\/done)?$/);
    if (domainRenewMatch && request.method === "GET") {
      return domainRenewMatch[2] ? handleDomainRenewDone(request, domainRenewMatch[1]) : handleDomainRenewPay(request, env, domainRenewMatch[1]);
    }
    const extraPagesMatch = url.pathname.match(/^\/api\/extra-pages\/([A-Za-z0-9-]{1,64})(\/done)?$/);
    if (extraPagesMatch && request.method === "GET") {
      return extraPagesMatch[2] ? handleExtraPagesDone(request) : handleExtraPagesPay(request, env, extraPagesMatch[1]);
    }
    // Customer accounts (stage 9 part 2): emailed sign-in link, session cookie, account summary.
    if (request.method === "POST" && url.pathname === "/api/account/sign-in") return handleSignIn(request, env);
    if (request.method === "POST" && url.pathname === "/api/account/sign-out") return handleSignOut(request, env);
    if (request.method === "GET" && url.pathname === "/api/account/me") return handleMe(request, env);
    // The owner's own menu editor (stage 15): read and save the live menu of a business on the signed-in account.
    if ((request.method === "GET" || request.method === "POST") && url.pathname === "/api/account/menu") return handleMenuEditor(request, env);
    if (request.method === "POST" && url.pathname === "/api/account/menu/languages") return handleMenuLanguages(request, env);
    if (request.method === "POST" && url.pathname === "/api/account/menu/design") return handleMenuDesign(request, env);
    if (request.method === "POST" && url.pathname === "/api/account/menu/plus") return handleMenuPlus(request, env);
    if ((request.method === "GET" || request.method === "POST") && url.pathname === "/api/account/menu/translations") return handleMenuTranslations(request, env);
    const accountOpen = url.pathname.match(/^\/api\/account\/open\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (accountOpen && (request.method === "GET" || request.method === "POST")) return handleOpen(request, env, accountOpen[1].toLowerCase());
    // Abandoned-checkout follow-up (stage 9 part 2): the emailed link reopens the same order in a new Stripe session.
    const resumeMatch = url.pathname.match(/^\/api\/checkout\/resume\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (resumeMatch && (request.method === "GET" || request.method === "POST")) return handleCheckoutResume(request, env, resumeMatch[1].toLowerCase());
    // Online Menu + QR after year one: Menu Care checkout bound to the business that owns the menu.
    const hostingMatch = url.pathname.match(/^\/api\/menu-hosting\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (hostingMatch && (request.method === "GET" || request.method === "POST")) return handleMenuHostingRenewal(request, env, hostingMatch[1].toLowerCase());
    // Product samples: the newest real self-test output of each product, renamed "Sample Cafe", private links removed.
    const sampleMatch = url.pathname.match(/^\/api\/samples\/(menu|accessibility|conversion|social|google-visibility|google-care|website|app)(?:\/(.*))?$/);
    if (sampleMatch && (request.method === "GET" || request.method === "HEAD")) return handleSample(request, env, sampleMatch[1], sampleMatch[2] || "");
    // A cancelled plan's "Restart my plan" button (email and account page).
    const restartMatch = url.pathname.match(/^\/api\/plan-restart\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (restartMatch && request.method === "GET") return handlePlanRestart(request, env, restartMatch[1].toLowerCase());
    const portalMatch = url.pathname.match(/^\/api\/billing-portal\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (portalMatch && (request.method === "GET" || request.method === "POST")) {
      return handleBillingPortal(request, env, portalMatch[1].toLowerCase());
    }
    // Stage 10: Nino design services brief (after payment) and staff merch.
    const designBriefMatch = url.pathname.match(/^\/api\/design-brief\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (designBriefMatch && (request.method === "GET" || request.method === "POST")) return handleDesignBrief(request, env, designBriefMatch[1].toLowerCase());
    const merchLogoMatch = url.pathname.match(/^\/api\/merch-logo\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (merchLogoMatch && (request.method === "GET" || request.method === "HEAD")) return handleMerchLogo(request, env, merchLogoMatch[1].toLowerCase());
    const merchUploadMatch = url.pathname.match(/^\/api\/merch-upload\/([0-9a-f-]{36}\.(?:png|jpg))$/);
    if (merchUploadMatch && (request.method === "GET" || request.method === "HEAD")) return handleMerchUpload(request, env, merchUploadMatch[1]);
    if (request.method === "GET" && url.pathname === "/api/merch/products") return handleMerchProducts(request, env, ctx);
    if (request.method === "POST" && url.pathname === "/api/merch/logo") return handleMerchLogoUpload(request, env);
    if (request.method === "POST" && url.pathname === "/api/merch/quote") return handleMerchQuote(request, env);
    if (request.method === "POST" && url.pathname === "/api/merch/checkout") return handleMerchCheckout(request, env);
    const deliveryMatch = url.pathname.match(/^\/api\/delivery\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (deliveryMatch && request.method === "GET") {
      return handleDeliveryDownload(request, env, deliveryMatch[1].toLowerCase());
    }
    if (request.method === "OPTIONS") {
      return new Response(
        null,
        {
          headers: corsHeaders()
        }
      );
    }
    if (request.method === "GET" && url.pathname === "/api/db-health") {
      return databaseHealthCheck(
        env
      );
    }
    // Hybrid Mobile Apps (src/store-app/hybrid.js): live content for the owner's two apps' native screens.
    const hybridMatch = url.pathname.match(/^\/api\/app-hybrid\/([a-z]{1,20})$/);
    if (hybridMatch) return withNoSetupWords(await handleHybridContent(request, env, hybridMatch[1], { ctx }));
    const appLinksMatch = url.pathname.match(/^\/api\/app-links\/([a-z]{1,20})$/);
    if (appLinksMatch) return handleAppStoreLinks(request, env, appLinksMatch[1]);
    // Private client quote pages (menu-made.com/q/<id>): tick items, check out for exactly that total.
    const clientQuoteMatch = url.pathname.match(/^\/api\/client-quote\/([a-z0-9-]{8,60})(?:\/(checkout))?$/);
    if (clientQuoteMatch && request.method !== "OPTIONS") return handleClientQuote(request, env, clientQuoteMatch[1], clientQuoteMatch[2] || "");
    if (request.method === "GET" && url.pathname === "/api/catalog") {
      return getSiteCatalog(env);
    }
    if (request.method === "GET" && url.pathname === "/api/offers") {
      return getPublicOffers(
        env
      );
    }
    if (request.method === "GET" && url.pathname === "/api/menu-package-quote") {
      try {
        const rawPages = url.searchParams.get("pages");
        if (!rawPages || !/^\d+$/.test(rawPages)) {
          throw new CheckoutValidationError("Choose a menu page count from 1 to 50.");
        }
        return jsonResponse({ ok: true, quote: quoteMenuPackage(Number(rawPages)) });
      } catch (error) {
        return jsonResponse({ ok: false, error: error.message }, 400);
      }
    }
    if (request.method === "POST" && url.pathname === "/api/funnel-event") {
      return recordFunnelEvent(
        request,
        env
      );
    }
    if (request.method === "GET" && url.pathname === "/api/onboarding") {
      return getOnboarding(
        request,
        env
      );
    }
    if (request.method === "POST" && url.pathname === "/api/onboarding") {
      return saveOnboarding(
        request,
        env
      );
    }
    if (request.method === "POST" && url.pathname === "/api/onboarding/start") {
      return startProductionNow(request, env);
    }
    if (request.method === "POST" && url.pathname === "/api/onboarding/upload") {
      return uploadOnboardingAsset(
        request,
        env
      );
    }
    if (request.method === "POST" && url.pathname === "/api/production/run-next") {
      return runNextProductionStep(
        request,
        env
      );
    }
    if (request.method === "POST" && url.pathname === "/api/stripe-webhook") {
      return handleStripeWebhook(
        request,
        env
      );
    }
    if (url.pathname === "/api/owner-sandbox/link" && (request.method === "GET" || request.method === "POST")) return handleOwnerSandboxLink(request, env);
    if (request.method === "POST" && url.pathname === "/api/create-checkout-test") {
      // Owner only (Nov 13, 2026): a test checkout runs real production, so it needs the emailed owner pass.
      if (!await sandboxPassFromBody(env, request)) return Response.json({ ok: false, error: "Test checkout is for the Menu-made owner only." }, { status: 403, headers: { "Access-Control-Allow-Origin": "*" } });
      return createCheckoutSessionTest(
        request,
        env
      );
    }
    if (request.method === "POST" && (url.pathname === "/api/create-checkout" || url.pathname === "/api/create-checkout-session")) {
      return createCheckoutSession(
        request,
        env
      );
    }
    return new Response(
      "Not Found",
      {
        status: 404
      }
    );
  }
};

// The Guest App's own API (notifications and rewards) is the only place on a customer address that takes a POST.
const APP_API_PATH = /^app\/api\//;
// OPTIONS reaches it too: the Mobile App (stage 11 part 2) asks before posting to rewards (guest-app/native.js).
const methodAllowed = (request, path) => request.method === "GET" || request.method === "HEAD" || ((request.method === "POST" || request.method === "OPTIONS") && APP_API_PATH.test(path || ""));

// One slug serves the website at / and the Guest App at /app/. A slug with only an app opens the app from its root.
async function serveSlug(request, env, slug, path) {
  const app = /^app(?:\/(.*))?$/.exec(path || "");
  if (app) return handleLiveApp(request, env, slug, app[1] || "");
  if (!path && env.DB) {
    const redirect = await appOnlyRedirect(request, env, slug);
    if (redirect) return redirect;
  }
  return handleLiveSite(request, env, slug, path);
}

const mmWorkerWithBooking = {
  async fetch(request, env, ctx) {
    // <name>.menu-made.com: reserved names pass through to the existing site, every other name is a customer website.
    const host = siteHostAction(request, env);
    if (host.action === "pass") return fetch(request);
    if (host.action === "site") {
      if (!methodAllowed(request, host.path)) return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return serveSlug(request, env, host.slug, host.path);
    }
    if (host.action === "none") {
      // A customer's own domain (via Cloudflare for SaaS). Our own hostnames never reach the database here.
      const customSlug = await customHostSlug(env, new URL(request.url).hostname).catch(() => null);
      if (customSlug) {
        if (!methodAllowed(request, new URL(request.url).pathname.replace(/^\/+/, ""))) return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
        return serveSlug(request, env, customSlug, new URL(request.url).pathname.replace(/^\/+/, ""));
      }
    }
    if (['/api/booking', '/api/inquiry'].includes(new URL(request.url).pathname)) {
      const response = await mmBookingHandler.fetch(request, mmBookingEnvironment(env), ctx);
      const origin = request.headers.get("Origin") || "";
      if (origin === "capacitor://localhost" || origin === "https://localhost") {
        const out = new Response(response.body, response);
        out.headers.set("Access-Control-Allow-Origin", origin);
        out.headers.set("Vary", "Origin");
        return out;
      }
      return response;
    }
    return worker_default.fetch(request, env, ctx);
  },
  async scheduled(event, realEnv, ctx) {
    // Stage 12, task 8: count this tick's D1 queries (Workers Paid allows 1,000 per invocation).
    const counter = realEnv.DB ? countingDb(realEnv.DB) : null;
    const env = counter ? { ...realEnv, DB: counter.db } : realEnv;
    const app = (request) => mmWorkerWithBooking.fetch(request, env, ctx);
    ctx.waitUntil((async () => {
      // Sandbox self-test steps run before and after production so a test order moves quickly.
      await advanceSelfTests(env, app).catch((error) => console.error("Self-test failed:", error instanceof Error ? error.message : String(error)));
      await runScheduledProduction(env).catch((error) => {
        console.error("Scheduled production failed:", error instanceof Error ? error.message : String(error));
      });
      // Prospect search, drafts and auto-send: started by the worker on time (GitHub's own timer ran hours late).
      await kickProspectJobs(env).catch((error) => console.error("Prospect jobs failed:", error instanceof Error ? error.message : String(error)));
      // Domains bought at checkout: register, point, tell the buyer (every tick, a few at a time).
      await runDomainPurchases(env).catch((error) => console.error("Domain purchases failed:", error instanceof Error ? error.message : String(error)));
      // Domain renewals: once a day, pay-link emails before expiry; auto-renew on only once the buyer has paid.
      await runDomainRenewals(env).catch((error) => console.error("Domain renewals failed:", error instanceof Error ? error.message : String(error)));
      // Menu previews: one reminder about 2 days in when no order came from it (hourly, 9 am to 7 pm Pacific).
      await runPreviewReminders(env).catch((error) => console.error("Preview reminders failed:", error instanceof Error ? error.message : String(error)));
      // Owner stats: Monday morning, each live menu's numbers by email and to linked phones in the MΞNU app.
      await runWeeklyMenuStats(env).catch((error) => console.error("Weekly menu stats failed:", error instanceof Error ? error.message : String(error)));
      // Stage 14: the owner's monthly marketing report, the 1st of each month about 8 am Pacific.
      await runMonthlyReport(env).catch((error) => console.error("Monthly report failed:", error instanceof Error ? error.message : String(error)));
      // Logos waiting on Nino for 4+ days: one owner alert each (hourly, on the :15 tick).
      // Nino's app: a push when a new design enters its 24-hour early access (hourly, on the :25 tick).
      if (new Date().getUTCMinutes() >= 25 && new Date().getUTCMinutes() < 30) await announceNinoDrops(env).catch((error) => console.error("Nino app drops failed:", error instanceof Error ? error.message : String(error)));
      if (new Date().getUTCMinutes() >= 15 && new Date().getUTCMinutes() < 20) await alertStaleHandLogos(env).catch((error) => console.error("Nino logo check failed:", error instanceof Error ? error.message : String(error)));
      // Owner "Latest outputs" link, when one is requested (self_tests kind OWNER_OUTPUTS_LINK).
      await runOwnerOutputsLink(env).catch((error) => console.error("Outputs link failed:", error instanceof Error ? error.message : String(error)));
      // Previews already emailed to prospects: rebuilt in place with the current generator designs (Nov 10, 2026, owner).
      await upgradeProspectMenus(env).catch((error) => console.error("Prospect menu upgrade failed:", error instanceof Error ? error.message : String(error)));
      await rebuildProspectSites(env).catch((error) => console.error("Prospect site rebuild failed:", error instanceof Error ? error.message : String(error)));
      // Website previews: the same single reminder, on the half-hour tick.
      await runWebsitePreviewReminders(env).catch((error) => console.error("Website preview reminders failed:", error instanceof Error ? error.message : String(error)));
      await advanceSelfTests(env, app).catch((error) => console.error("Self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceSubscriptionSelfTests(env, app).catch((error) => console.error("Subscription self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceRoutingSelfTests(env, app).catch((error) => console.error("Routing self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceMenuCareSelfTests(env, app).catch((error) => console.error("Menu Care self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceSocialPostsSelfTests(env, app).catch((error) => console.error("Social Posts self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceAccessibilitySelfTests(env, app).catch((error) => console.error("Accessibility self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceConversionSelfTests(env, app).catch((error) => console.error("Conversion Fix self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceWebsiteSelfTests(env, app).catch((error) => console.error("Website Package self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceWebsiteCareSelfTests(env, app).catch((error) => console.error("Website Care self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceSiteFilesSelfTests(env, app).catch((error) => console.error("Your Website self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceHolidayMenuSelfTests(env, app).catch((error) => console.error("Holiday Menu self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceMenuPlanSelfTests(env, app).catch((error) => console.error("MΞNU Plus / Pro self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceFreeMenuSelfTests(env, app).catch((error) => console.error("Free plan self-test failed:", error instanceof Error ? error.message : String(error)));
      await nudgeWaitingRenders(env).catch((error) => console.error("Renderer nudge failed:", error instanceof Error ? error.message : String(error)));
      await alertStaleRenders(env).catch((error) => console.error("Stale render check failed:", error instanceof Error ? error.message : String(error)));
      await advanceWebsiteTrialSelfTests(env, app).catch((error) => console.error("Website trial self-test failed:", error instanceof Error ? error.message : String(error)));
      await sendQueuedPushes(env).catch((error) => console.error("Guest App notifications failed:", error instanceof Error ? error.message : String(error)));
      await nudgeNativePushes(env).catch((error) => console.error("Native push nudge failed:", error instanceof Error ? error.message : String(error)));
      await sendAndroidPushes(env).catch((error) => console.error("Android notifications failed:", error instanceof Error ? error.message : String(error)));
      await ensureOwnStoreApps(env).catch((error) => console.error("Own Mobile Apps failed:", error instanceof Error ? error.message : String(error)));
      await sendOwnAppPushLinks(env).catch((error) => console.error("Own app push links failed:", error instanceof Error ? error.message : String(error)));
      await advanceStoreApps(env).catch((error) => console.error("Mobile App steps failed:", error instanceof Error ? error.message : String(error)));
      await scheduleYearlyRebuilds(env).catch((error) => console.error("Mobile App yearly rebuilds failed:", error instanceof Error ? error.message : String(error)));
      await holidayIconRebuilds(env).catch((error) => console.error("Mobile App holiday icon rebuilds failed:", error instanceof Error ? error.message : String(error)));
      await advanceStoreBuilds(env).catch((error) => console.error("Mobile App builds failed:", error instanceof Error ? error.message : String(error)));
      await advanceStoreListings(env).catch((error) => console.error("Mobile App listings failed:", error instanceof Error ? error.message : String(error)));
      await advanceGuestAppPushSelfTests(env, app).catch((error) => console.error("Guest App push self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceStoreAppSelfTests(env).catch((error) => console.error("Mobile App self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceGuestAppSelfTests(env, app).catch((error) => console.error("Guest App self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceGoogleSelfTests(env).catch((error) => console.error("Google self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceReviewRepliesSelfTests(env, app).catch((error) => console.error("Review Replies self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceGoogleCareSelfTests(env, app).catch((error) => console.error("Google Profile Care self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceGoogleVisibilitySelfTests(env, app).catch((error) => console.error("Google Visibility self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceStage5ExitTests(env, app).catch((error) => console.error("Stage 5 exit test failed:", error instanceof Error ? error.message : String(error)));
      await advanceDomainSetupSelfTests(env).catch((error) => console.error("Domain setup self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceSandboxCancels(env).catch((error) => console.error("Sandbox cancel failed:", error instanceof Error ? error.message : String(error)));
      await advanceAccountSelfTests(env).catch((error) => console.error("Account self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceAbandonedCheckoutSelfTests(env, app).catch((error) => console.error("Abandoned checkout self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceMenuHostingSelfTests(env).catch((error) => console.error("Menu hosting self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceNinoDesignSelfTests(env, app).catch((error) => console.error("Nino design self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceStaffMerchSelfTests(env, app).catch((error) => console.error("Staff merch self-test failed:", error instanceof Error ? error.message : String(error)));
      await advanceMoneyPathsSelfTests(env).catch((error) => console.error("Money paths check failed:", error instanceof Error ? error.message : String(error)));
      await advanceEmailHealthSelfTests(env).catch((error) => console.error("Email health check failed:", error instanceof Error ? error.message : String(error)));
      await dailyCoverageReport(env).catch((error) => console.error("Daily coverage report failed:", error instanceof Error ? error.message : String(error)));
      // Once an hour: design-brief reminders and staff merch tracking emails.
      await remindDesignBriefs(env).catch((error) => console.error("Design brief reminders failed:", error instanceof Error ? error.message : String(error)));
      await emailMerchTracking(env).catch((error) => console.error("Merch tracking failed:", error instanceof Error ? error.message : String(error)));
      // Once an hour: one reminder email to buyers who left a checkout unpaid 24-72 hours ago.
      await maybeFollowUpAbandonedCheckouts(env).catch((error) => console.error("Abandoned checkout follow-up failed:", error instanceof Error ? error.message : String(error)));
      await runDomainWatch(env).catch((error) => console.error("Domain watch failed:", error instanceof Error ? error.message : String(error)));
      await runSiteHealthPass(env).catch((error) => console.error("Site health pass failed:", error instanceof Error ? error.message : String(error)));
      // Once a day: reconcile subscriptions with Stripe and create annual plans' monthly jobs.
      await runDailySubscriptionPass(env).catch((error) => console.error("Daily subscription pass failed:", error instanceof Error ? error.message : String(error)));
      if (counter) await saveTickCount(realEnv.DB, counter.stats).catch(() => null);
    })());
    return mmBookingHandler.scheduled(event, mmBookingEnvironment(env), ctx);
  }
};

export { worker_default, mmWorkerWithBooking };
export default mmWorkerWithBooking;
