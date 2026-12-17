import test from "node:test";
import assert from "node:assert/strict";
import { normalizeArewaSlipCatalogue } from "./arewa-slip-catalogue.js";

test("accepts an explicitly active NGN slip and preserves the supplier price", () => {
  const result = normalizeArewaSlipCatalogue({ data: [{ field_code: "S701", name: "NIN slip", price: "1500.00", currency: "NGN", status: "active" }] });
  assert.equal(result.status, "available");
  assert.equal(result.slips[0]?.supplierCostNaira, "1500.00");
  assert.equal(result.slips[0]?.providerStatus, "available");
});

test("does not treat a missing status as available", () => {
  const result = normalizeArewaSlipCatalogue([{ code: "S701", price: 1500, currency: "NGN" }]);
  assert.equal(result.slips[0]?.providerStatus, "unknown");
  assert.equal(result.slips[0]?.supplierCostNaira, null);
});

test("does not approve prices without explicit NGN currency", () => {
  const result = normalizeArewaSlipCatalogue([{ code: "S701", price: 1500, status: "active" }]);
  assert.equal(result.slips[0]?.currency, null);
  assert.equal(result.slips[0]?.supplierCostNaira, null);
});

test("rejects zero, negative, malformed and excessive-decimal prices", () => {
  const result = normalizeArewaSlipCatalogue([
    { code: "S701", price: 0, currency: "NGN", status: "active" },
    { code: "S702", price: -1, currency: "NGN", status: "active" },
    { code: "S703", price: "1,500", currency: "NGN", status: "active" },
    { code: "S704", price: "1.234", currency: "NGN", status: "active" },
  ]);
  assert.equal(result.slips.length, 4);
  assert.ok(result.slips.every((slip) => slip.supplierCostNaira === null));
});

test("distinguishes an empty catalogue from an unrecognised response", () => {
  assert.equal(normalizeArewaSlipCatalogue({ data: [] }).status, "empty");
  const unknown = normalizeArewaSlipCatalogue({ result: { items: [] } });
  assert.equal(unknown.status, "unrecognised");
  assert.equal(unknown.diagnostics.responseShape, "unrecognised");
});

test("filters unsupported codes and reports row counts without exposing raw rows", () => {
  const result = normalizeArewaSlipCatalogue({ data: [
    { code: "S701", price: 100, currency: "NGN", status: "active" },
    { code: "OTHER", price: 200, currency: "NGN", status: "active", phone: "not-returned" },
  ] });
  assert.equal(result.returnedCount, 1);
  assert.equal(result.diagnostics.rawRowCount, 2);
  assert.equal(result.diagnostics.rejectedRows, 1);
  assert.equal(JSON.stringify(result).includes("not-returned"), false);
});

test("does not interpret generic success as an active slip status", () => {
  const result = normalizeArewaSlipCatalogue([{ code: "S701", price: 1500, currency: "NGN", status: "success" }]);
  assert.equal(result.slips[0]?.providerStatus, "unknown");
  assert.equal(result.slips[0]?.supplierCostNaira, null);
});

test("accepts explicit boolean active state and rejects explicit inactive state", () => {
  const result = normalizeArewaSlipCatalogue([
    { code: "S701", price: 1500, currency: "NGN", is_active: true },
    { code: "S702", price: 1500, currency: "NGN", is_active: false },
  ]);
  assert.equal(result.slips[0]?.supplierCostNaira, "1500.00");
  assert.equal(result.slips[1]?.providerStatus, "unavailable");
  assert.equal(result.slips[1]?.supplierCostNaira, null);
});

test("rejects rows inside an explicitly unsuccessful supplier wrapper", () => {
  const result = normalizeArewaSlipCatalogue({
    status: false,
    data: [{ code: "S701", price: 1500, currency: "NGN", status: "active" }],
  });
  assert.equal(result.status, "unrecognised");
  assert.equal(result.slips.length, 0);
  assert.equal(result.diagnostics.responseShape, "supplier_error");
});

test("rejects explicit error and failed supplier wrapper statuses", () => {
  for (const status of ["error", "failed", "failure"]) {
    const result = normalizeArewaSlipCatalogue({
      status,
      data: [{ code: "S701", price: 1500, currency: "NGN", status: "active" }],
    });
    assert.equal(result.status, "unrecognised");
    assert.equal(result.slips.length, 0);
  }
});

test("rejects an unsuccessful nested supplier data wrapper", () => {
  const result = normalizeArewaSlipCatalogue({
    data: { status: false, slips: [{ code: "S701", price: 1500, currency: "NGN", status: "active" }] },
  });
  assert.equal(result.status, "unrecognised");
  assert.equal(result.slips.length, 0);
});
