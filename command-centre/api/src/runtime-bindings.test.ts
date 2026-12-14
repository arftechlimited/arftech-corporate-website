import assert from "node:assert/strict";
import { test } from "node:test";
import { getPublicEnquiryFetch, setPublicEnquiryFetch } from "./runtime-bindings.js";

test("stores and returns the Worker-native public enquiry fetch implementation", () => {
  const workerFetch: typeof fetch = async () => new Response("worker-native");
  setPublicEnquiryFetch(workerFetch);
  assert.equal(getPublicEnquiryFetch(), workerFetch);
  setPublicEnquiryFetch(undefined);
  assert.equal(getPublicEnquiryFetch(), undefined);
});
