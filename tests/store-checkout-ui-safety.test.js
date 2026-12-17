import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [store, checkout, html, accountLive, serviceCentre, previewCatalogueProxy, previewEnquiriesProxy] = await Promise.all([
  readFile(new URL("../store.js", import.meta.url), "utf8"),
  readFile(new URL("../store-checkout-ui.js", import.meta.url), "utf8"),
  readFile(new URL("../store.html", import.meta.url), "utf8"),
  readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8"),
  readFile(new URL("../customer-service-centre-20261204.js", import.meta.url), "utf8"),
  readFile(new URL("../functions/public/catalogue/products.js", import.meta.url), "utf8"),
  readFile(new URL("../functions/public/catalogue/enquiries.js", import.meta.url), "utf8"),
]);

test("catalogue checkout buttons carry product identity, server price and stock metadata", () => {
  assert.match(store, /data-checkout-id=/);
  assert.match(store, /data-checkout-price=/);
  assert.match(store, /data-checkout-stock=/);
  assert.match(store, /const canCheckout = hasPrice && stockQuantity > 0/);
  assert.match(store, /canCheckout \?/);
  assert.match(store, /stockLabel \?/);
  assert.doesNotMatch(store, /disabled[^\n]*Out of stock/);
});

test("checkout uses the saved catalogue shipping address without a duplicate checkout form", () => {
  assert.doesNotMatch(checkout, /data-guest-form|data-checkout-form-panel/);
  assert.match(checkout, /data-saved-address-form/);
  assert.match(checkout, /data-checkout-address-summary/);
  assert.match(checkout, /shipping_address_line1/);
  assert.match(checkout, /\/api\/store\/guest-checkout/);
  assert.match(checkout, /X-Guest-Order-Access/);
  assert.ok(checkout.includes('path.startsWith("/api/store/guest-orders/")'));
  assert.ok(checkout.includes('state.accessToken && (path === "/api/store/guest-checkout"'));
  assert.match(checkout, /crypto\.getRandomValues/);
});

test("missing guest receipt capability clears stale callback state and permits a fresh checkout", () => {
  assert.match(checkout, /if \(!token\) \{[\s\S]*?state\.orderId = null;[\s\S]*?state\.accessToken = null;/);
  assert.match(checkout, /sessionStorage\.removeItem\("arftech-last-store-receipt-order"\)/);
  assert.match(checkout, /cleanUrl\.searchParams\.delete\("store_order"\)/);
  assert.match(checkout, /Do not pay again for that order/);
});

test("guest checkout waits for an accepted delivery quote before Paystack initialization", () => {
  assert.match(checkout, /delivery_quote_status/);
  assert.match(checkout, /\/paystack\/initialize/);
  assert.match(checkout, /accept: true/);
  assert.match(checkout, /No payment has been initiated/);
});

test("guest checkout does not accept browser-submitted product price or delivery total", () => {
  assert.doesNotMatch(checkout, /unit_price_kobo\s*:/);
  assert.doesNotMatch(checkout, /body:\s*JSON\.stringify\(\{[^}]*grand_total_kobo\s*:/s);
  assert.doesNotMatch(checkout, /body:\s*JSON\.stringify\(\{[^}]*amount_kobo\s*:/s);
});

test("saved address prepares the order before either final payment option appears", () => {
  assert.ok(checkout.includes("beginSavedAddressCheckout"));
  assert.ok(checkout.includes("prefillCheckoutFromSavedAddress"));
  assert.ok(checkout.includes("data-checkout-edit-address"));
  assert.ok(!checkout.includes("data-guest-form"));
  assert.ok(checkout.includes("data-final-paystack"));
  assert.ok(checkout.includes("data-final-wallet"));
  assert.ok(checkout.includes("data-accept-quote"));
  assert.ok(checkout.includes("/wallet/claim-guest"));
  assert.ok(checkout.includes("getCustomerToken"));
  assert.ok(checkout.includes("/api/customer/wallet"));
  assert.ok(checkout.includes("/wallet/confirm"));
  assert.ok(checkout.includes("confirm: true"));
  assert.ok(checkout.includes("data-final-payment"));
  assert.doesNotMatch(checkout, /data-wallet-form/);
  assert.doesNotMatch(checkout, /data-wallet-accept/);
  assert.ok(!checkout.includes('request("/api/customer/orders"'));
  assert.match(checkout, /balance_kobo/);
  assert.match(checkout, /No money has been deducted|No debit was made/);
  assert.ok(!checkout.includes("transaction_type:"));
});



test("production keeps official API origins while Pages previews route to isolated test APIs", () => {
  assert.ok(html.includes('meta name="arftech-api-base" content="https://catalogue-api.arftech.com.ng"'));
  assert.ok(html.includes('meta name="arftech-platform-api-base" content="https://api.arftech.com.ng"'));
  assert.ok(html.includes('meta name="arftech-catalogue-api-base" content="https://catalogue-api.arftech.com.ng"'));
  assert.match(store, /endsWith\("\.arftech-store-ui-review\.pages\.dev"\)/);
  assert.match(store, /previewCatalogueBase\\s*\\|\\|\\s*document\\.querySelector/);
  assert.match(checkout, /arftech-store-saved-address-preview-api\.arftechlimited\.workers\.dev/);
  assert.match(previewCatalogueProxy, /request\.method !== "GET"/);
  assert.match(previewEnquiriesProxy, /preview_submission_disabled/);
  assert.doesNotMatch(html, /onrender\.com/i);
});

test("production catalogue reads use only the dedicated catalogue origin, never the customer platform API", () => {
  const catalogueLoader = store.slice(store.indexOf("async function loadPublicCatalogue"), store.indexOf("sortSelect?.addEventListener"));
  assert.match(catalogueLoader, /const catalogueBase = previewCatalogueBase \|\|/);
  assert.ok(catalogueLoader.includes('meta[name="arftech-catalogue-api-base"]'));
  assert.match(catalogueLoader, /requestCatalogue\(catalogueBase\)/);
  assert.doesNotMatch(catalogueLoader, /meta\[name="arftech-api-base"\]/);
  assert.doesNotMatch(catalogueLoader, /Promise\.any\(.*bases/s);
});

test("Wallet checkout requires a separate explicit confirmation and supports customer receipt recovery", () => {
  assert.match(checkout, /store-wallet-confirm-dialog/);
  assert.match(checkout, /Confirm payment/);
  assert.match(checkout, /Wallet payment cancelled\. No debit was made/);
  assert.match(checkout, /wallet\/confirm/);
  assert.match(checkout, /wallet_receipt/);
  assert.match(checkout, /renderPaidReceipt\(receiptOrder, "wallet"/);
  assert.match(checkout, /Download receipt \(PDF\)/);
  assert.match(checkout, /payment_method/);
});

test("customer sign-in returns to the same prepared order for Wallet payment", () => {
  assert.match(checkout, /arftech-pending-wallet-order/);
  assert.match(checkout, /arftech-guest-order-/);
  assert.match(checkout, /arftech-wallet-store-return/);
  assert.match(accountLive, /arftech-wallet-store-return/);
  assert.ok(accountLive.includes('window.location.replace("/store")'));
  assert.match(checkout, /Resume the same prepared order after customer sign-in/);
});

test("Wallet Add Money opens the current funding dialog after the wallet renderer refreshes it", () => {
  assert.match(serviceCentre, /document\.querySelector\("#wallet-funding-dialog"\)\?\.showModal\(\)/);
  assert.match(accountLive, /dialog && dialog.contains\(panel\)/);
  assert.match(accountLive, /dialog\.replaceChildren\(\)/);
  assert.match(accountLive, /async function loadCustomerWallet\(\) \{[\s\S]*?renderWalletFundingPanel\(\)[\s\S]*?customerRequest\("\/api\/customer\/wallet"\)/);
  assert.doesNotMatch(accountLive, /wallet-funding-dialog"\)\?\.remove\(\)/);
});

test("guest and Wallet checkout load the attributed Nigeria State/LGA dataset and cascade LGA choices", () => {
  assert.match(checkout, /data\/nigeria-state-lgas\.json/);
  assert.match(checkout, /stateSelect\.addEventListener\("change"/);
  assert.match(checkout, /name="lga"/);
  assert.match(checkout, /lga:String\(a\.shipping_lga\?\?a\.lga\?\?""\)/);
  assert.match(checkout, /nigeria_location_data_invalid/);
});

test("Normal delivery waits for an ARFTECH Operations quote before payment", () => {
  assert.match(checkout, /delivery team will confirm the route-specific fee and ETA/);
  assert.match(checkout, /confirming the Normal delivery fee and ETA for your route/);
  assert.match(checkout, /No payment has been initiated/);
});

test("shared order quote is calculated before the final Paystack or Wallet decision", () => {
  assert.ok(checkout.includes('requestAutomaticDeliveryQuote("normal", "guest")'));
  assert.ok(checkout.includes("pollOrderQuote()"));
  assert.match(checkout, /delivery_quote_status/);
  assert.match(checkout, /data-final-wallet/);
  assert.match(checkout, /qualifies for ARFTECH free shipping/);
});

test("guest and Wallet checkout never expose manual delivery speed choices", () => {
  assert.match(checkout, /Checking free-delivery eligibility and calculating any delivery charge/);
  assert.match(checkout, /if \(deliveryOptions\) deliveryOptions\.hidden = true/);
  assert.doesNotMatch(checkout, /deliveryOptions\.hidden = false/);
  assert.doesNotMatch(checkout, /deliveryOptions\.hidden = error\.message/);
});


test("customer data catalogue independently loads Regular Data and SME Data for each network", () => {
  assert.match(accountLive, /\/api\/customer\/data\/plans\?network=/);
  assert.match(accountLive, /\/api\/customer\/sme-data\/plans\?network=/);
  assert.match(accountLive, /const \[regularResult, smeResult\] = await Promise\.allSettled/);
  assert.match(accountLive, /options\.push\(\{ value: "sme_data", label: "SME Data" \}\)/);
  assert.match(accountLive, /addCategory\("SME Data bundles", smePlans, "sme_data"\)/);
  assert.match(accountLive, /button\.dataset\.dataCategory/);
});

test("SME Data quick selection keeps the SME category and uses its own purchase endpoint", () => {
  assert.match(accountLive, /categorySelect\.value = category/);
  assert.match(accountLive, /selected\.category === "sme_data"/);
  assert.match(accountLive, /\/api\/customer\/sme-data\/purchase\?network=/);
  assert.match(accountLive, /SME_DATA_NETWORK_KEYS\[selected\.network\.key\]/);
});

test("pending Paystack funding response reuses the existing reference instead of inviting a new checkout", () => {
  assert.match(accountLive, /error\.code === "wallet_funding_pending"/);
  assert.match(accountLive, /error\.payload\?\.funding/);
  assert.match(accountLive, /referenceInput\.value = String\(pendingFunding\.reference/);
  assert.match(accountLive, /Resume existing Paystack checkout/);
  assert.match(accountLive, /An earlier wallet payment is still awaiting confirmation/);
});

test("wallet overview displays pending reservations from the complete API ledger summary", () => {
  assert.match(accountLive, /wallet\.pending_debit_reservations_kobo/);
  assert.match(accountLive, /#welcome-wallet-reservations/);
  assert.match(accountLive, /Pending reservations:/);
  assert.match(accountLive, /Pending reservations: unavailable/);
});


test("Regular Data catalogue shows API readiness reasons and fails closed unless purchase is explicitly enabled", () => {
  assert.match(accountLive, /pricing_policy_unavailable: "Purchases temporarily unavailable/);
  assert.match(accountLive, /provider_verification_pending: "Not yet available/);
  assert.match(accountLive, /availabilityMessages\[readinessStatus\]/);
  assert.match(accountLive, /plan\.purchase_enabled === true/);
  assert.match(accountLive, /option\.disabled = plan\.purchase_enabled !== true/);
  assert.match(accountLive, /plan\.purchase_enabled !== true \?/);
  assert.match(accountLive, /filter\(plan => plan\.purchase_enabled === true\)/);
  assert.doesNotMatch(accountLive, /purchase_enabled !== false|purchase_enabled === false/);
  assert.doesNotMatch(accountLive, /approved 5% data markup/);
});


test("Regular Data readiness status is propagated from the API response into each network card", () => {
  assert.match(accountLive, /function renderDataNetworkCard\(network, regularPlans, smePlans, error, purchaseStatus\)/);
  assert.match(accountLive, /purchaseStatus: regularResult\.status === "fulfilled" \? String\(regularResult\.value\?\.purchase_status \|\| ""\) : ""/);
  assert.match(accountLive, /renderDataNetworkCard\(result\.network, result\.regularPlans, result\.smePlans, result\.error, result\.purchaseStatus\)/);
  assert.match(accountLive, /String\(purchaseStatus \|\| ""\)\.toLowerCase\(\)/);
  assert.doesNotMatch(accountLive, /String\(result\.purchase_status \|\| ""\)/);
});


test("an available catalogue does not label an individually unapproved bundle as purchasable", () => {
  assert.match(accountLive, /available: "This bundle is not approved for purchase yet"/);
  assert.match(accountLive, /availability\.textContent = plan\.purchase_enabled === true/);
  assert.match(accountLive, /if \(plan\.purchase_enabled === true\) \{/);
});
