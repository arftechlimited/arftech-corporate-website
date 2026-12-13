export interface GuestStoreReceiptLine {
  productName: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}
export interface GuestStoreReceipt {
  orderId: string;
  receiptType?: "customer" | "company";
  paymentMethod: "paystack" | "wallet";
  orderNumber: string;
  recipient: string;
  customerName: string;
  phone: string;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryState: string;
  subtotalKobo: number;
  deliveryKobo: number;
  paystackFeeKobo: number;
  chargedKobo: number;
  reference: string;
  paidAt: string | null;
  lines: GuestStoreReceiptLine[];
}
export interface GuestStoreReceiptSender {
  send(receipt: GuestStoreReceipt): Promise<{ providerMessageId: string }>;
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
function money(kobo: number): string {
  if (!Number.isSafeInteger(kobo) || kobo < 0) throw new Error("invalid_receipt_amount");
  return "₦" + (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export class ResendGuestStoreReceiptSender implements GuestStoreReceiptSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (!apiKey || apiKey.trim() !== apiKey || apiKey.length > 512
      || !from || from.trim() !== from || from.length > 320 || !from.includes("@")) {
      throw new Error("invalid_store_receipt_email_configuration");
    }
  }
  async send(receipt: GuestStoreReceipt): Promise<{ providerMessageId: string }> {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(receipt.recipient) || receipt.recipient.length > 320
      || !receipt.orderId || !receipt.orderNumber || !receipt.reference
      || !["paystack", "wallet"].includes(receipt.paymentMethod)
      || !Number.isSafeInteger(receipt.chargedKobo) || receipt.chargedKobo <= 0
      || !Number.isSafeInteger(receipt.paystackFeeKobo) || receipt.paystackFeeKobo < 0
      || receipt.chargedKobo !== receipt.subtotalKobo + receipt.deliveryKobo + receipt.paystackFeeKobo
      || receipt.lines.reduce((sum, line) => sum + line.lineTotalKobo, 0) !== receipt.subtotalKobo) {
      throw new Error("invalid_store_receipt");
    }
    const itemsHtml = receipt.lines.map(line =>
      "<tr><td style=\"padding:9px;border-bottom:1px solid #e5e7eb\">" + escapeHtml(line.productName)
      + "</td><td style=\"padding:9px;text-align:center;border-bottom:1px solid #e5e7eb\">" + line.quantity
      + "</td><td style=\"padding:9px;text-align:right;border-bottom:1px solid #e5e7eb\">" + money(line.lineTotalKobo)
      + "</td></tr>").join("");
    const rows = [
      ["Product subtotal", money(receipt.subtotalKobo)],
      ["Delivery", money(receipt.deliveryKobo)],
      ...(receipt.paymentMethod === "paystack" && receipt.paystackFeeKobo > 0
        ? [["Paystack processing fee", money(receipt.paystackFeeKobo)] as [string, string]]
        : []),
      ["Total paid", money(receipt.chargedKobo)],
    ];
    const totalsHtml = rows.map(([label, value], index) =>
      "<tr><td style=\"padding:8px;text-align:right;" + (index === 3 ? "font-weight:bold;border-top:2px solid #183d28;" : "")
      + "\">" + label + "</td><td style=\"padding:8px;text-align:right;" + (index === 3 ? "font-weight:bold;border-top:2px solid #183d28;" : "")
      + "\">" + value + "</td></tr>").join("");
    const address = [receipt.deliveryAddress, receipt.deliveryCity, receipt.deliveryState].filter(Boolean).join(", ");
    const paidAt = receipt.paidAt ? new Date(receipt.paidAt).toUTCString() : "Payment confirmed";
    const html = "<div style=\"font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#17251c\">"
      + "<div style=\"background:#102b1b;padding:22px;color:white\"><div style=\"font-size:12px;letter-spacing:2px\">ARFTECH LIMITED</div><h1 style=\"margin:10px 0 0\">Payment receipt</h1></div>"
      + "<p>Hello " + escapeHtml(receipt.customerName) + ",</p><p>We have confirmed your payment. Thank you for shopping with ARFTECH Unique Store.</p>"
      + "<p><b>Order:</b> " + escapeHtml(receipt.orderNumber) + "<br><b>Payment reference:</b> " + escapeHtml(receipt.reference)
      + "<br><b>Payment method:</b> " + (receipt.paymentMethod === "wallet" ? "ARFTECH Digital Wallet" : "Paystack")
      + "<br><b>Payment date:</b> " + escapeHtml(paidAt) + "<br><b>Status:</b> PAID</p>"
      + "<h2>Order items</h2><table style=\"width:100%;border-collapse:collapse\"><thead><tr><th style=\"text-align:left;padding:9px\">Item</th><th>Qty</th><th style=\"text-align:right\">Amount</th></tr></thead><tbody>" + itemsHtml + "</tbody></table>"
      + "<table style=\"width:100%;margin-top:12px\">" + totalsHtml + "</table>"
      + "<h2>Delivery details</h2><p>" + escapeHtml(address) + "<br>Contact: " + escapeHtml(receipt.phone) + "</p>"
      + "<p>This email confirms payment only. Delivery updates will follow through ARFTECH.</p><p>Thank you,<br><b>ARFTECH LIMITED</b><br>Building practical technology for a connected world</p></div>";
    const text = [
      "ARFTECH LIMITED — UNIQUE STORE PAYMENT RECEIPT",
      "Order: " + receipt.orderNumber,
      "Payment status: PAID",
      "Payment method: " + (receipt.paymentMethod === "wallet" ? "ARFTECH Digital Wallet" : "Paystack"),
      "Payment reference: " + receipt.reference,
      "Payment date: " + paidAt,
      "",
      "ITEMS",
      ...receipt.lines.map(line => line.productName + " × " + line.quantity + " — " + money(line.lineTotalKobo)),
      "",
      "Product subtotal: " + money(receipt.subtotalKobo),
      "Delivery: " + money(receipt.deliveryKobo),
      ...(receipt.paymentMethod === "paystack" && receipt.paystackFeeKobo > 0 ? ["Paystack processing fee: " + money(receipt.paystackFeeKobo)] : []),
      "Total paid: " + money(receipt.chargedKobo),
      "",
      "Delivery address: " + address,
      "Contact: " + receipt.phone,
      "",
      "Thank you for shopping with ARFTECH LIMITED.",
    ].join("\n");
    const response = await this.fetcher.call(globalThis, "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": "arftech-store-receipt-" + receipt.orderId + "-" + (receipt.receiptType || "customer"),
      },
      body: JSON.stringify({
        from: this.from,
        to: [receipt.recipient],
        subject: "ARFTECH Unique Store — Payment receipt " + receipt.orderNumber,
        html,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("store_receipt_provider_rejected_" + response.status);
    const body = await response.json() as { id?: unknown };
    if (typeof body.id !== "string" || !body.id || body.id.length > 256) {
      throw new Error("store_receipt_provider_response_invalid");
    }
    return { providerMessageId: body.id };
  }
}
