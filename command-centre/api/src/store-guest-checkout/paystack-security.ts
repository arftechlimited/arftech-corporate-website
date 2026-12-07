import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paystack signs the exact raw request body with HMAC-SHA512.
 * Call this before parsing or transforming the webhook body.
 */
export function verifyPaystackWebhookSignature(
  rawBody: Buffer | Uint8Array,
  suppliedSignature: string | undefined,
  secretKey: string | undefined,
): boolean {
  if (!secretKey || !suppliedSignature || !/^[a-f0-9]{128}$/i.test(suppliedSignature)) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody).digest();
  const supplied = Buffer.from(suppliedSignature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export interface PaystackSuccessfulCharge {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string | null;
  customer?: { email?: string | null } | null;
}

/** Validate the provider's successful-charge fields against our immutable order snapshot. */
export function isPaystackChargeForOrder(
  charge: PaystackSuccessfulCharge,
  expected: { reference: string; amountKobo: number; email: string },
): boolean {
  return charge.status === "success"
    && typeof charge.reference === "string"
    && charge.reference === expected.reference
    && Number.isSafeInteger(charge.amount)
    && charge.amount === expected.amountKobo
    && charge.currency === "NGN"
    && typeof charge.customer?.email === "string"
    && charge.customer.email.toLowerCase() === expected.email.toLowerCase();
}

/** Retain exact bytes only for the dedicated Paystack webhook URL. */
export function capturePaystackWebhookRawBody(
  request: { originalUrl: string; rawBody?: Buffer },
  buffer: Buffer,
): void {
  if (request.originalUrl.split("?")[0] === "/api/store/paystack/webhook") {
    request.rawBody = Buffer.from(buffer);
  }
}
