import assert from "node:assert/strict";
import { test } from "node:test";
import { ResendPublicEnquiryNotifier } from "./public-enquiry-notifier.js";

const enquiry = {
  referenceCode: "WEB-ABC1234567",
  contactName: "Amina <Customer>",
  contactEmail: "amina@example.com",
  contactPhone: "+2348000000000",
  productName: "Network switch",
  message: "Please send details & pricing.",
  urgency: "normal" as const,
  purpose: "discussion" as const,
};

test("sends customer acknowledgement and internal staff alert independently", async () => {
  const requests: Array<{ body: string; key: string }> = [];
  const fetcher: typeof fetch = async (_input, init) => {
    requests.push({
      body: String(init?.body || ""),
      key: new Headers(init?.headers).get("Idempotency-Key") || "",
    });
    return new Response(JSON.stringify({ id: "email_" + requests.length }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "ARFTECH <noreply@arftech.com.ng>", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify(enquiry);
  assert.equal(result.customerAcknowledgementSent, true);
  assert.equal(result.staffNotificationSent, true);
  assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "accepted", httpStatus: 200 });
  assert.deepEqual(result.staffNotificationDiagnostic, { status: "accepted", httpStatus: 200 });
  assert.equal(requests.length, 2);
  assert.ok(requests.some(request => request.key === "arftech-enquiry-ack-WEB-ABC1234567"));
  assert.ok(requests.some(request => request.key === "arftech-enquiry-alert-WEB-ABC1234567"));
  assert.ok(requests.every(request => request.body.includes("Amina &lt;Customer&gt;") || request.body.includes("Amina <Customer>")));
});

test("does not attempt customer acknowledgement when no email address is supplied", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ id: "email_staff" }), { status: 200 });
  };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify({ ...enquiry, contactEmail: "" });
  assert.equal(result.customerAcknowledgementSent, false);
  assert.equal(result.staffNotificationSent, true);
  assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "missing_recipient" });
  assert.deepEqual(result.staffNotificationDiagnostic, { status: "accepted", httpStatus: 200 });
  assert.equal(calls, 1);
});

test("reports delivery failure without throwing", async () => {
  const fetcher: typeof fetch = async () => new Response("provider unavailable", { status: 503 });
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify(enquiry);
  assert.equal(result.customerAcknowledgementSent, false);
  assert.equal(result.staffNotificationSent, false);
  assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "provider_rejected", httpStatus: 503, providerErrorCode: undefined });
  assert.deepEqual(result.staffNotificationDiagnostic, { status: "provider_rejected", httpStatus: 503, providerErrorCode: undefined });
});

test("classifies network timeouts without exposing request details", async () => {
  const fetcher: typeof fetch = async () => { throw new DOMException("request aborted", "TimeoutError"); };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify(enquiry);
  assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "transport_timeout", errorName: "TimeoutError" });
  assert.deepEqual(result.staffNotificationDiagnostic, { status: "transport_timeout", errorName: "TimeoutError" });
});

test("routes agriculture enquiries to the agriculture mailbox", async () => {
  const recipients: string[][] = [];
  const fetcher: typeof fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body || "{}")) as { to?: string[] };
    recipients.push(payload.to || []);
    return new Response(JSON.stringify({ id: "email_" + recipients.length }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const notifier = new ResendPublicEnquiryNotifier(
    "test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher, "agro@arftech.com.ng",
  );
  await notifier.notify({ ...enquiry, category: "Agriculture" });
  assert.ok(recipients.some(to => to[0] === "agro@arftech.com.ng"));
  assert.ok(recipients.some(to => to[0] === "amina@example.com"));
});

test("routes non-agriculture enquiries to the general mailbox", async () => {
  const recipients: string[][] = [];
  const fetcher: typeof fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body || "{}")) as { to?: string[] };
    recipients.push(payload.to || []);
    return new Response(JSON.stringify({ id: "email_" + recipients.length }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const notifier = new ResendPublicEnquiryNotifier(
    "test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher, "agro@arftech.com.ng",
  );
  await notifier.notify({ ...enquiry, category: "ICT infrastructure" });
  assert.ok(recipients.some(to => to[0] === "info@arftech.com.ng"));
});


test("logs safe provider diagnostics without exposing response bodies or credentials", async () => {
  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args); };
  try {
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({
      name: "validation_error",
      message: "Sensitive provider response details must not be logged",
    }), { status: 422, headers: { "Content-Type": "application/json" } });
    const notifier = new ResendPublicEnquiryNotifier("private-test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
    const result = await notifier.notify(enquiry);
    assert.equal(result.customerAcknowledgementSent, false);
    assert.equal(result.staffNotificationSent, false);
    assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "provider_rejected", httpStatus: 422, providerErrorCode: "validation_error" });
    assert.deepEqual(result.staffNotificationDiagnostic, { status: "provider_rejected", httpStatus: 422, providerErrorCode: "validation_error" });
    assert.equal(warnings.length, 2);
    assert.ok(warnings.every(entry => JSON.stringify(entry).includes('"httpStatus":422')));
    assert.ok(warnings.every(entry => !JSON.stringify(entry).includes("Sensitive provider response details")));
    assert.ok(warnings.every(entry => !JSON.stringify(entry).includes("private-test-key")));
  } finally {
    console.warn = originalWarn;
  }
});

test("can send only the selected enquiry notification", async () => {
  const requests: Array<{ key: string; to: string[] }> = [];
  const fetcher: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body || "{}")) as { to?: string[] };
    requests.push({
      key: new Headers(init?.headers).get("Idempotency-Key") || "",
      to: body.to || [],
    });
    return new Response(JSON.stringify({ id: "email_selected" }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify(enquiry, {
    customerAcknowledgement: false,
    staffNotification: true,
  });
  assert.equal(result.customerAcknowledgementSent, false);
  assert.equal(result.staffNotificationSent, true);
  assert.deepEqual(result.customerAcknowledgementDiagnostic, { status: "not_requested" });
  assert.deepEqual(result.staffNotificationDiagnostic, { status: "accepted", httpStatus: 200 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.key, "arftech-enquiry-alert-WEB-ABC1234567");
  assert.deepEqual(requests[0]?.to, ["info@arftech.com.ng"]);
});


test("connectivity check separately probes neutral HTTPS and authenticated Resend without sending email", async () => {
  const requests: Array<{ url: string; method: string; authorization: string | null }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push({ url: String(input), method: init?.method || "GET",
      authorization: new Headers(init?.headers).get("Authorization") });
    return new Response(String(input).includes("resend.com") ? JSON.stringify({ data: [{ id: "domain_123" }] }) : "ok", {
      status: 200, headers: { "Content-Type": String(input).includes("resend.com") ? "application/json" : "text/plain" },
    });
  };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  assert.deepEqual(await notifier.checkConnectivity(), {
    timeoutSignal: { created: true },
    workerNetwork: { reachable: true, status: "reachable", httpStatus: 200 },
    resendApi: { reachable: true, status: "accepted", httpStatus: 200 },
  });
  assert.deepEqual(requests, [
    { url: "https://www.cloudflare.com/cdn-cgi/trace", method: "GET", authorization: null },
    { url: "https://api.resend.com/domains", method: "GET", authorization: "Bearer test-key" },
  ]);
});

test("connectivity check distinguishes general network failure from Resend rejection and sanitizes errors", async () => {
  const rejected = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng",
    async input => String(input).includes("resend.com")
      ? new Response(JSON.stringify({ name: "invalid_api_key", message: "do not expose" }), { status: 401 })
      : new Response("ok", { status: 200 }));
  assert.deepEqual(await rejected.checkConnectivity(), {
    timeoutSignal: { created: true },
    workerNetwork: { reachable: true, status: "reachable", httpStatus: 200 },
    resendApi: { reachable: true, status: "provider_rejected", httpStatus: 401, providerErrorCode: "invalid_api_key" },
  });
  const failed = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng",
    async input => { if (String(input).includes("resend.com")) throw new TypeError("private transport detail"); return new Response("ok"); });
  assert.deepEqual(await failed.checkConnectivity(), {
    timeoutSignal: { created: true },
    workerNetwork: { reachable: true, status: "reachable", httpStatus: 200 },
    resendApi: { reachable: false, status: "transport_error", errorName: "TypeError" },
  });
  const bothFailed = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng",
    async () => { throw new TypeError("private transport detail"); });
  assert.deepEqual(await bothFailed.checkConnectivity(), {
    timeoutSignal: { created: true },
    workerNetwork: { reachable: false, status: "transport_error", errorName: "TypeError" },
    resendApi: { reachable: false, status: "transport_error", errorName: "TypeError" },
  });
});

test("reports timeout-signal construction failure and still attempts both HTTPS probes without a signal", async () => {
  const originalTimeout = AbortSignal.timeout;
  const requests: Array<{ url: string; hasSignal: boolean }> = [];
  Object.defineProperty(AbortSignal, "timeout", {
    configurable: true,
    value: () => { throw new TypeError("private timeout construction detail"); },
  });
  try {
    const fetcher: typeof fetch = async (input, init) => {
      requests.push({ url: String(input), hasSignal: Boolean(init?.signal) });
      return new Response(String(input).includes("resend.com") ? JSON.stringify({ data: [] }) : "ok", { status: 200 });
    };
    const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
    assert.deepEqual(await notifier.checkConnectivity(), {
      timeoutSignal: { created: false, errorName: "TypeError" },
      workerNetwork: { reachable: true, status: "reachable", httpStatus: 200 },
      resendApi: { reachable: true, status: "accepted", httpStatus: 200 },
    });
    assert.deepEqual(requests, [
      { url: "https://www.cloudflare.com/cdn-cgi/trace", hasSignal: false },
      { url: "https://api.resend.com/domains", hasSignal: false },
    ]);
  } finally {
    Object.defineProperty(AbortSignal, "timeout", { configurable: true, writable: true, value: originalTimeout });
  }
});


test("exposes only safe transport cause identifiers for outbound HTTPS diagnostics", async () => {
  const fetcher: typeof fetch = async () => {
    const error = new TypeError("fetch failed: private URL, address and credentials must not appear");
    Object.defineProperty(error, "cause", { value: { name: "ConnectError", code: "UND_ERR_CONNECT_TIMEOUT", message: "private detail" } });
    throw error;
  };
  const notifier = new ResendPublicEnquiryNotifier("private-test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.checkConnectivity();
  assert.deepEqual(result.workerNetwork, {
    reachable: false, status: "transport_timeout", errorName: "TypeError",
    causeName: "ConnectError", causeCode: "UND_ERR_CONNECT_TIMEOUT",
  });
  assert.deepEqual(result.resendApi, {
    reachable: false, status: "transport_timeout", errorName: "TypeError",
    causeName: "ConnectError", causeCode: "UND_ERR_CONNECT_TIMEOUT",
  });
  assert.equal(JSON.stringify(result).includes("private detail"), false);
  assert.equal(JSON.stringify(result).includes("private URL"), false);
  assert.equal(JSON.stringify(result).includes("private-test-key"), false);
});

test("does not expose unsafe transport cause strings", async () => {
  const fetcher: typeof fetch = async () => {
    const error = new TypeError("fetch failed");
    Object.defineProperty(error, "cause", { value: { name: "Error", code: "https://private.example/path?token=secret" } });
    throw error;
  };
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.checkConnectivity();
  assert.deepEqual(result.workerNetwork, { reachable: false, status: "transport_error", errorName: "TypeError", causeName: "Error" });
});
