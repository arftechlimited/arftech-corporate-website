import assert from "node:assert/strict";
import { test } from "node:test";
import { createCommandCentreUnavailableResponse, getPublicEnquiryFetch, setPublicEnquiryFetch } from "./runtime-bindings.js";

test("stores and returns the Worker-native public enquiry fetch implementation", () => {
  const workerFetch: typeof fetch = async () => new Response("worker-native");
  setPublicEnquiryFetch(workerFetch);
  assert.equal(getPublicEnquiryFetch(), workerFetch);
  setPublicEnquiryFetch(undefined);
  assert.equal(getPublicEnquiryFetch(), undefined);
});

test("Command Centre unavailable response never exposes runtime diagnostics", async () => {
  const response = createCommandCentreUnavailableResponse();
  const body = await response.json();
  const serialized = JSON.stringify(body);

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(body, {
    status: "unavailable",
    service: "arftech-command-centre",
  });
  assert.equal(serialized.includes("InternalError"), false);
  assert.equal(serialized.includes("sensitive-token-value"), false);
});
