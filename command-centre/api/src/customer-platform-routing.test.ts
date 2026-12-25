import assert from "node:assert/strict";
import test from "node:test";
import { isCustomerPlatformRequest } from "./customer-platform-routing.js";

test("routes the platform health endpoint through the private service binding", () => {
  assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng/api/health")), true);
});

test("routes the public services catalogue through the private service binding", () => {
  assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng/api/services/catalogue")), true);
});

test("routes customer identity, orders, and wallet endpoints to the platform API", () => {
  for (const path of [
    "/api/customer/me",
    "/api/customer/profile",
    "/api/customer/orders",
    "/api/customer/orders/11111111-1111-4111-8111-111111111111/wallet/confirm",
    "/api/customer/wallet",
    "/api/customer/wallet/fund",
  ]) {
    assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng" + path)), true, path);
  }
});

test("routes public Store checkout status through the platform API", () => {
  assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng/api/store/checkout/status")), true);
});

test("routes guest checkout, guest order, and Paystack webhook endpoints", () => {
  for (const path of [
    "/api/store/guest-checkout",
    "/api/store/guest-orders/11111111-1111-4111-8111-111111111111",
    "/api/store/guest-orders/11111111-1111-4111-8111-111111111111/cancel",
    "/api/store/guest-orders/11111111-1111-4111-8111-111111111111/paystack/initialize",
    "/api/payments/paystack/webhook",
    "/api/paystack/webhook",
  ]) {
    assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng" + path)), true, path);
  }
});

test("routes automatic guest delivery quote to the customer platform order owner", () => {
  const path = "/api/store/guest-orders/11111111-1111-4111-8111-111111111111/delivery-quote/automatic";
  assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng" + path)), true, path);
});

test("routes only the platform's internal guest/customer order operations", () => {
  for (const path of [
    "/api/internal/store/delivery-queue",
    "/api/internal/store/orders",
    "/api/internal/store/orders/11111111-1111-4111-8111-111111111111/reconcile-stock",
    "/api/internal/store/customer-orders/11111111-1111-4111-8111-111111111111/delivery-quote",
  ]) {
    assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng" + path)), true, path);
  }
});

test("leaves Command Centre staff, catalogue, fulfilment, and stock endpoints on the existing Worker", () => {
  for (const path of [
    "/api/healthz",
    "/api/internal/stock/reservations",
    "/api/internal/store/delivery-rates",
    "/api/store-fulfilment/orders",
    "/api/catalogue/products",
    "/api/admin/users",
  ]) {
    assert.equal(isCustomerPlatformRequest(new Request("https://api.arftech.com.ng" + path)), false, path);
  }
});
