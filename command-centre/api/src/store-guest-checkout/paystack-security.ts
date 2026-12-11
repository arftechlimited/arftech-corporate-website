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
  requested_amount: number;
  fees: number;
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
    && Number.isSafeInteger(charge.requested_amount)
    && Number.isSafeInteger(charge.fees)
    && charge.requested_amount === expected.amountKobo
    && charge.fees >= 0
    && charge.amount === charge.requested_amount + charge.fees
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
    request.rawBody = buffer;
  }
}

export interface GuestOrderSettlementSnapshot {
  status: string;
  paymentStatus: string;
  stockCommitStatus: string;
  deliveryQuoteStatus: string;
  subtotalKobo: number;
  deliveryTotalKobo: number;
  grandTotalKobo: number;
  deliveryQuoteExpiresAt: string | Date | null;
}

export interface GuestReservationSettlementSnapshot {
  status: string;
  expiresAt: string | Date;
  quantity: number;
}

/**
 * A paid webhook may commit stock only while the accepted delivery quote and
 * every stock hold are still valid. This is a precondition, not a substitute
 * for rechecking and locking these rows inside the settlement transaction.
 */
export function isGuestOrderReadyForSettlement(
  order: GuestOrderSettlementSnapshot,
  reservations: GuestReservationSettlementSnapshot[],
  now: Date = new Date(),
): boolean {
  if (order.status !== "awaiting_payment"
    || !["pending", "processing"].includes(order.paymentStatus)
    || order.stockCommitStatus !== "pending"
    || order.deliveryQuoteStatus !== "accepted"
    || !Number.isSafeInteger(order.subtotalKobo)
    || !Number.isSafeInteger(order.deliveryTotalKobo)
    || !Number.isSafeInteger(order.grandTotalKobo)
    || order.subtotalKobo <= 0
    || order.deliveryTotalKobo < 0
    || order.grandTotalKobo !== order.subtotalKobo + order.deliveryTotalKobo
    || !order.deliveryQuoteExpiresAt
    || !Number.isFinite(new Date(order.deliveryQuoteExpiresAt).getTime())
    || new Date(order.deliveryQuoteExpiresAt).getTime() <= now.getTime()
    || reservations.length === 0) return false;

  return reservations.every(reservation => {
    const expiresAt = new Date(reservation.expiresAt).getTime();
    return reservation.status === "reserved"
      && Number.isSafeInteger(reservation.quantity)
      && reservation.quantity > 0
      && Number.isFinite(expiresAt)
      && expiresAt > now.getTime();
  });
}
