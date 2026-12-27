import assert from "node:assert/strict";
import { test } from "node:test";
import { createCommandCentreUnavailableResponse, getCustomerAddressPlatformFetch, getPartnerNetworkPlatformFetch, getIdFinderStaffPlatformFetch, getPublicEnquiryFetch, setCustomerAddressPlatformFetch, setPartnerNetworkPlatformFetch, setIdFinderStaffPlatformFetch, setPublicEnquiryFetch } from "./runtime-bindings.js";

test("stores and returns the Worker-native public enquiry fetch implementation", () => {
  const workerFetch: typeof fetch = async () => new Response("worker-native");
  setPublicEnquiryFetch(workerFetch);
  assert.equal(getPublicEnquiryFetch(), workerFetch);
  setPublicEnquiryFetch(undefined);
  assert.equal(getPublicEnquiryFetch(), undefined);
});

test("keeps the Partner Network platform service binding explicit and independently resettable", () => {
  const partnerFetch: typeof fetch = async () => new Response("partner-platform");
  const customerFetch: typeof fetch = async () => new Response("customer-platform");

  setCustomerAddressPlatformFetch(customerFetch);
  setPartnerNetworkPlatformFetch(partnerFetch);

  assert.equal(getPartnerNetworkPlatformFetch(), partnerFetch);
  assert.equal(getCustomerAddressPlatformFetch(), customerFetch);
  assert.notEqual(getPartnerNetworkPlatformFetch(), getCustomerAddressPlatformFetch());

  setPartnerNetworkPlatformFetch(undefined);
  assert.equal(getPartnerNetworkPlatformFetch(), undefined);
  assert.equal(getCustomerAddressPlatformFetch(), customerFetch);

  setCustomerAddressPlatformFetch(undefined);
});

test("keeps the ID Finder staff verifier binding private and independently resettable", async () => {
  const idFinderFetch: typeof fetch = async () => new Response("idfinder-private-worker");
  const customerFetch: typeof fetch = async () => new Response("customer-platform");
  const partnerFetch: typeof fetch = async () => new Response("partner-platform");

  setCustomerAddressPlatformFetch(customerFetch);
  setPartnerNetworkPlatformFetch(partnerFetch);
  setIdFinderStaffPlatformFetch(idFinderFetch);

  assert.equal(getIdFinderStaffPlatformFetch(), idFinderFetch);
  assert.notEqual(getIdFinderStaffPlatformFetch(), getCustomerAddressPlatformFetch());
  assert.notEqual(getIdFinderStaffPlatformFetch(), getPartnerNetworkPlatformFetch());
  assert.equal(await (await getIdFinderStaffPlatformFetch()!(new Request("https://private.invalid"))).text(), "idfinder-private-worker");

  setIdFinderStaffPlatformFetch(undefined);
  assert.equal(getIdFinderStaffPlatformFetch(), undefined);
  assert.equal(getCustomerAddressPlatformFetch(), customerFetch);
  assert.equal(getPartnerNetworkPlatformFetch(), partnerFetch);

  setPartnerNetworkPlatformFetch(undefined);
  setCustomerAddressPlatformFetch(undefined);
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
