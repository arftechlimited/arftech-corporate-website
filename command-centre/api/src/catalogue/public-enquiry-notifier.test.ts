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
  assert.deepEqual(result, { customerAcknowledgementSent: true, staffNotificationSent: true });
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
  assert.deepEqual(result, { customerAcknowledgementSent: false, staffNotificationSent: true });
  assert.equal(calls, 1);
});

test("reports delivery failure without throwing", async () => {
  const fetcher: typeof fetch = async () => new Response("provider unavailable", { status: 503 });
  const notifier = new ResendPublicEnquiryNotifier("test-key", "noreply@arftech.com.ng", "info@arftech.com.ng", fetcher);
  const result = await notifier.notify(enquiry);
  assert.deepEqual(result, { customerAcknowledgementSent: false, staffNotificationSent: false });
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
    assert.deepEqual(result, { customerAcknowledgementSent: false, staffNotificationSent: false });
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
  assert.deepEqual(result, { customerAcknowledgementSent: false, staffNotificationSent: true });
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.key, "arftech-enquiry-alert-WEB-ABC1234567");
  assert.deepEqual(requests[0]?.to, ["info@arftech.com.ng"]);
});
