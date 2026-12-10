import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [store, checkout, html, accountLive, serviceCentre] = await Promise.all([
  readFile(new URL("../store.js", import.meta.url), "utf8"),
  readFile(new URL("../store-checkout-ui.js", import.meta.url), "utf8"),
  readFile(new URL("../store.html", import.meta.url), "utf8"),
  readFile(new URL("../account-live-20261203a.js", import.meta.url), "utf8"),
  readFile(new URL("../customer-service-centre-20261204.js", import.meta.url), "utf8"),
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

test("guest checkout collects customer contact and Nigerian delivery details", () => {
  for (const field of ["fullName", "phone", "email", "address", "city", "state", "lga"]) {
    assert.match(checkout, new RegExp('name="' + field + '"'));
  }
  assert.match(checkout, /\/api\/store\/guest-checkout/);
  assert.match(checkout, /X-Guest-Order-Access/);
  assert.match(checkout, /crypto\.getRandomValues/);
});

test("guest checkout waits for an accepted delivery quote before Paystack initialization", () => {
  assert.match(checkout, /delivery_quote_status/);
  assert.match(checkout, /\/paystack\/initialize/);
  assert.match(checkout, /accept: true/);
  assert.match(checkout, /No payment has been initiated/);
});

test("guest checkout does not accept browser-submitted product price or delivery total", () => {
  assert.doesNotMatch(checkout, /unit_price_kobo\s*:/);
  assert.doesNotMatch(checkout, /grand_total_kobo\s*:/);
  assert.doesNotMatch(checkout, /body:\s*JSON\.stringify\(\{[^}]*amount_kobo\s*:/s);
});

test("authenticated Wallet checkout checks balance and completes from one checkout-page payment action", () => {
  assert.match(checkout, /getCustomerToken/);
  assert.match(checkout, /api\/customer\/orders/);
  assert.match(checkout, /delivery-address/);
  assert.match(checkout, /delivery-quote\/accept/);
  assert.match(checkout, /api\/customer\/wallet/);
  assert.match(checkout, /wallet\/confirm/);
  assert.match(checkout, /confirm: true/);
  assert.match(checkout, /\$\("\[data-wallet-accept\]"\)\.addEventListener\("click"/);
  assert.match(checkout, /createInternalNeonAuth/);
  assert.match(checkout, /Pay with ARFTECH Wallet/);
  assert.match(checkout, /Retry Wallet payment after adding funds/);
  assert.doesNotMatch(checkout, /window\.confirm/);
  assert.doesNotMatch(checkout, /data-wallet-pay/);
  assert.match(checkout, /balance_kobo/);
  assert.match(checkout, /No money has been deducted|No debit will be made/);
  assert.doesNotMatch(checkout, /transaction_type\s*:/);
  assert.doesNotMatch(checkout, /body:\s*JSON\.stringify\(\{[^}]*amount_kobo\s*:/s);
});

test("checkout UI points to the official ARFTECH platform API without changing catalogue API", () => {
  assert.match(html, /arftech-platform-api-base/);
  assert.match(html, /https:\/\/api\.arftech\.com\.ng/);
  assert.doesNotMatch(html, /onrender\.com/i);
  assert.match(html, /arftech-catalogue-api-base/);
});

test("customer sign-in returns to the selected Store Wallet checkout", () => {
  assert.match(checkout, /arftech-wallet-store-product/);
  assert.match(checkout, /arftech-wallet-store-return/);
  assert.match(accountLive, /arftech-wallet-store-return/);
  assert.match(accountLive, /window\.location\.replace\("\/store"\)/);
  assert.match(checkout, /Restore the selected product after the customer signs in/);
});

test("Wallet Add Money opens the current funding dialog after the wallet renderer refreshes it", () => {
  assert.match(serviceCentre, /document\.querySelector\("#wallet-funding-dialog"\)\?\.showModal\(\)/);
  assert.match(accountLive, /dialog && dialog.contains\(panel\)/);
  assert.match(accountLive, /dialog\.replaceChildren\(\)/);
  assert.doesNotMatch(accountLive, /wallet-funding-dialog"\)\?\.remove\(\)/);
});

test("guest and Wallet checkout load the attributed Nigeria State/LGA dataset and cascade LGA choices", () => {
  assert.match(checkout, /data\/nigeria-state-lgas\.json/);
  assert.match(checkout, /stateSelect\.addEventListener\("change"/);
  assert.match(checkout, /name="lga"/);
  assert.match(checkout, /lga: String\(fields\.get\("lga"\)\)/);
  assert.match(checkout, /nigeria_location_data_invalid/);
});

test("Wallet checkout automatically requests delivery pricing and hides options for verified free shipping", () => {
  assert.match(checkout, /pollAuthenticatedQuote\(\)/);
  assert.match(checkout, /requestAutomaticDeliveryQuote\("normal", "wallet"\)/);
  assert.match(checkout, /\/api\/customer\/orders\//);
  assert.match(checkout, /\/delivery-quote\/automatic/);
  assert.match(checkout, /Number\.isSafeInteger\(Number\(order\.delivery_quote_amount_kobo\)\) && Number\(order\.delivery_quote_amount_kobo\) >= 0/);
  assert.match(checkout, /const freeShipping = delivery === 0/);
  assert.match(checkout, /deliveryOptions\.hidden = freeShipping/);
  assert.match(checkout, /qualifies for ARFTECH free shipping/);
});


test("guest and Wallet checkout never expose manual delivery speed choices", () => {
  assert.match(checkout, /Checking free-delivery eligibility and calculating any delivery charge/);
  assert.match(checkout, /if \\(deliveryOptions\\) deliveryOptions\\.hidden = true/);
  assert.doesNotMatch(checkout, /deliveryOptions\\.hidden = false/);
  assert.doesNotMatch(checkout, /deliveryOptions\\.hidden = error\\.message/);
});
