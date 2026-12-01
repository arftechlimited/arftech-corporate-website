import assert from "node:assert/strict";
import { test } from "node:test";
import { ResendQuotationEmailSender, type QuoteMail } from "./routes.js";

const quotation: QuoteMail = {
  to: "customer@example.com",
  quoteNumber: "ARF-Q-20261201-ABC123",
  customerName: "<Customer>",
  currency: "NGN",
  items: [{ description: "<script>alert(1)</script>", quantity: 2, unitPrice: 1250, lineTotal: 2500 }],
  subtotal: 2500,
  discountAmount: 0,
  deliveryFee: 500,
  taxAmount: 0,
  totalAmount: 3000,
  notes: "Quotation valid for seven days.",
  validUntil: "2026-12-08",
};

test("quotation email sends the ARFTECH quote and escapes customer-controlled HTML", async () => {
  let request: RequestInit | undefined;
  const sender = new ResendQuotationEmailSender(
    "re_test_key",
    "quotes@arftech.com.ng",
    async (_url, init) => {
      request = init;
      return new Response(JSON.stringify({ id: "email_test_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );

  const id = await sender.send(quotation);
  assert.equal(id, "email_test_123");
  assert.equal(request?.method, "POST");
  assert.equal((request?.headers as Record<string, string>)["Idempotency-Key"], "arftech-quote-" + quotation.quoteNumber);
  const payload = JSON.parse(String(request?.body)) as { to: string[]; subject: string; html: string; text: string };
  assert.deepEqual(payload.to, [quotation.to]);
  assert.match(payload.subject, /ARFTECH quotation/);
  assert.match(payload.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(payload.html, /<script>/);
  assert.match(payload.text, /NGN 3000\.00/);
});

test("quotation email reports provider rejection without claiming delivery", async () => {
  const sender = new ResendQuotationEmailSender(
    "re_test_key",
    "quotes@arftech.com.ng",
    async () => new Response("rejected", { status: 422 }),
  );
  await assert.rejects(() => sender.send(quotation), /quotation_email_delivery_failed/);
});

test("quotation email rejects incomplete sender configuration", () => {
  assert.throws(() => new ResendQuotationEmailSender("", "quotes@arftech.com.ng"), /invalid_quotation_email_configuration/);
});
