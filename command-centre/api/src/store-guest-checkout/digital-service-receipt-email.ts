export type DigitalServiceType = "airtime" | "data" | "sme_data";
export interface DigitalServiceReceipt {
  serviceOrderId: string;
  serviceType: DigitalServiceType;
  receiptType: "customer" | "company";
  recipient: string;
  customerName: string;
  serviceName: string;
  network: string;
  phone: string;
  amountKobo: number;
  reference: string;
  paidAt: string | null;
  testOnly?: boolean;
}
export interface DigitalServiceReceiptSender {
  send(receipt: DigitalServiceReceipt): Promise<{ providerMessageId: string }>;
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
function money(kobo: number): string {
  if (!Number.isSafeInteger(kobo) || kobo <= 0) throw new Error("invalid_digital_receipt_amount");
  return "₦" + (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export class ResendDigitalServiceReceiptSender implements DigitalServiceReceiptSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (!apiKey || apiKey.trim() !== apiKey || apiKey.length > 512
      || !from || from.trim() !== from || from.length > 320 || !from.includes("@")) {
      throw new Error("invalid_digital_receipt_email_configuration");
    }
  }
  async send(receipt: DigitalServiceReceipt): Promise<{ providerMessageId: string }> {
    if (!/^[0-9a-f-]{36}$/i.test(receipt.serviceOrderId)
      || !["airtime", "data", "sme_data"].includes(receipt.serviceType)
      || !["customer", "company"].includes(receipt.receiptType)
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(receipt.recipient) || receipt.recipient.length > 320
      || !receipt.customerName || receipt.customerName.length > 120
      || !receipt.serviceName || receipt.serviceName.length > 160
      || !receipt.network || receipt.network.length > 24
      || !/^0[789][0-9]{9}$/.test(receipt.phone)
      || !Number.isSafeInteger(receipt.amountKobo) || receipt.amountKobo <= 0
      || !receipt.reference || receipt.reference.length > 160) {
      throw new Error("invalid_digital_service_receipt");
    }
    if (receipt.testOnly !== undefined && typeof receipt.testOnly !== "boolean") throw new Error("invalid_digital_service_receipt");
    const paidAt = receipt.testOnly ? "Test delivery — no purchase or payment" : receipt.paidAt ? new Date(receipt.paidAt).toUTCString() : "Payment confirmed";
    const html = "<div style=\"font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17251c\">"
      + "<div style=\"background:#102b1b;padding:22px;color:white\"><div style=\"font-size:12px;letter-spacing:2px\">ArfDigital Service</div><h1 style=\"margin:10px 0 0\">Digital service receipt</h1></div>"
      + "<p>Hello " + escapeHtml(receipt.customerName) + ",</p><p>" + (receipt.testOnly ? "This is a test of ARFTECH digital receipt email delivery. No service was purchased and no payment was taken." : "Your " + escapeHtml(receipt.serviceType.replace("_", " ")) + " purchase has been confirmed.") + "</p>"
      + "<table style=\"width:100%;border-collapse:collapse\">"
      + [["Service", receipt.serviceName], ["Network", receipt.network], ["Recipient", receipt.phone],
        ["Amount", money(receipt.amountKobo)], ["Payment reference", receipt.reference],
        ["Payment date", paidAt], ["Status", receipt.testOnly ? "TEST ONLY — NO PURCHASE OR PAYMENT" : "PAID"]]
        .map(([label, value]) => "<tr><td style=\"padding:9px;border-bottom:1px solid #e5e7eb\">" + label
          + "</td><td style=\"padding:9px;text-align:right;border-bottom:1px solid #e5e7eb\">" + escapeHtml(String(value)) + "</td></tr>").join("")
      + "</table><p>" + (receipt.testOnly ? "This test message verifies email delivery only. It is not proof of a purchase or payment." : "This receipt confirms the successful service transaction.") + "</p>"
      + "<p>Thank you,<br><b>ArfDigital Service</b><br>Building practical technology for a connected world</p></div>";
    const text = [
      receipt.testOnly ? "ArfDigital Service — TEST ONLY DIGITAL RECEIPT (NO PURCHASE OR PAYMENT)" : "ArfDigital Service — DIGITAL SERVICE RECEIPT",
      "Service: " + receipt.serviceName,
      "Type: " + receipt.serviceType,
      "Network: " + receipt.network,
      "Recipient: " + receipt.phone,
      "Amount paid: " + money(receipt.amountKobo),
      "Payment reference: " + receipt.reference,
      "Payment date: " + paidAt,
      "Status: " + (receipt.testOnly ? "TEST ONLY — NO PURCHASE OR PAYMENT" : "PAID"),
      "",
      "Thank you,",
      "ArfDigital Service",
    ].join("\n");
    const response = await this.fetcher.call(globalThis, "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": "arftech-digital-receipt-" + receipt.serviceType + "-" + receipt.serviceOrderId + "-" + receipt.receiptType,
      },
      body: JSON.stringify({
        from: this.from,
        to: [receipt.recipient],
        subject: (receipt.testOnly ? "TEST ONLY — " : "") + "ArfDigital Service — " + receipt.serviceName + " receipt",
        html,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("digital_receipt_provider_rejected_" + response.status);
    const body = await response.json() as { id?: unknown };
    if (typeof body.id !== "string" || !body.id || body.id.length > 256) {
      throw new Error("digital_receipt_provider_response_invalid");
    }
    return { providerMessageId: body.id };
  }
}
