import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { initializePaystackTransaction, verifyPaystackTransaction } from "./paystack-client.js";
import { isGuestOrderReadyForSettlement, isPaystackChargeForOrder, verifyPaystackWebhookSignature } from "./paystack-security.js";
import type { GuestStoreReceipt, GuestStoreReceiptSender } from "./receipt-email.js";

interface PaymentTx {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface PaymentDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: PaymentTx) => Promise<T>): Promise<T>;
}
interface PaymentOrder {
  id: string;
  status: string;
  payment_status: string;
  stock_commit_status: string;
  delivery_quote_status: string;
  subtotal_kobo: string | number;
  delivery_total_kobo: string | number;
  grand_total_kobo: string | number;
  delivery_quote_expires_at: string | Date | null;
  customer_email: string;
  paystack_reference: string | null;
  order_number?: string;
  customer_full_name?: string;
  customer_phone?: string;
  delivery_address?: string;
  delivery_city?: string;
  delivery_state?: string;
  subtotal_kobo?: string | number;
  delivery_total_kobo?: string | number;
  paystack_fees_kobo?: string | number;
  paystack_amount_kobo?: string | number;
  paystack_paid_at?: string | Date | null;
  paystack_access_code?: string | null;
  paystack_authorization_url?: string | null;
}
interface Reservation {
  id: string;
  product_id: string;
  status: string;
  expires_at: string | Date;
  quantity: number;
}
const Uuid = z.string().uuid();
const GuestToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const VerifyBody = z.object({ reference: z.string().min(1).max(100).optional() }).strict();

function hashGuestToken(token: string): string {
  // Same SHA-256 capability hash used by the guest-order routes.
  return createHashHex(token);
}
function createHashHex(value: string): string {
  return requireHash(value);
}
function requireHash(value: string): string {
  // Kept in a tiny helper so no token value is ever persisted or logged.
  return createHash("sha256").update(value, "utf8").digest("hex");
}
function fail(res: Response, status: number, error: string) {
  return res.status(status).json({ error });
}
function guestToken(req: Request): string | null {
  const parsed = GuestToken.safeParse(req.header("x-guest-order-access") || "");
  return parsed.success ? parsed.data : null;
}
function safePaystackError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return ["paystack_not_configured", "invalid_paystack_initialization", "invalid_paystack_callback_url",
    "paystack_request_failed", "paystack_invalid_response", "paystack_invalid_initialization_result",
    "paystack_invalid_authorization_url", "invalid_paystack_reference"].includes(message)
    ? message : "paystack_temporarily_unavailable";
}

async function loadLockedOrder(tx: PaymentTx, orderId: string, tokenHash: string): Promise<PaymentOrder | null> {
  const result = await tx.query<PaymentOrder>(
    `SELECT id,status,payment_status,stock_commit_status,delivery_quote_status,
            subtotal_kobo,delivery_total_kobo,grand_total_kobo,delivery_quote_expires_at,
            customer_email,paystack_reference,paystack_access_code,paystack_authorization_url
     FROM public.store_guest_orders
     WHERE id=$1::uuid AND guest_token_hash=$2
     FOR UPDATE`,
    [orderId, tokenHash],
  );
  return result.rows[0] ?? null;
}

export async function settleVerifiedCharge(
  database: PaymentDatabase,
  orderId: string,
  reference: string,
  eventType: string,
  transaction: { status: string; reference: string; amount: number; requested_amount: number; fees: number; currency: string; paid_at?: string | null; customer?: { email?: string | null } | null },
): Promise<"paid" | "duplicate" | "reconciliation_required" | "not_ready" | "mismatch" | "not_found"> {
  return database.transaction(async tx => {
    const found = await tx.query<PaymentOrder>(
      `SELECT id,status,payment_status,stock_commit_status,delivery_quote_status,
              subtotal_kobo,delivery_total_kobo,grand_total_kobo,delivery_quote_expires_at,
              customer_email,paystack_reference
       FROM public.store_guest_orders
       WHERE id=$1::uuid AND paystack_reference=$2
       FOR UPDATE`,
      [orderId, reference],
    );
    const order = found.rows[0];
    if (!order) return "not_found";
    if (order.status === "paid" && order.payment_status === "paid" && order.stock_commit_status === "committed") return "duplicate";
    if (order.status === "payment_reconciliation_required" && order.payment_status === "paid") return "reconciliation_required";
    const amount = Number(order.grand_total_kobo);
    if (!isPaystackChargeForOrder(transaction, { reference, amountKobo: amount, email: order.customer_email })) return "mismatch";

    // Webhook and server verification converge on one ledger key per Paystack
    // reference. The order row is locked above, serializing both entry points.
    const eventResult = await tx.query<{ id: string; processing_status: string }>(
      `INSERT INTO public.store_guest_order_payment_events
       (order_id,provider_event_id,paystack_reference,event_type,processing_status,
        verified_amount_kobo,verified_currency,verified_customer_email,provider_paid_at,
        verified_requested_amount_kobo,verified_fees_kobo)
       VALUES ($1::uuid,$2,$3,$4,'received',$5,$6,$7,$8::timestamptz,$9,$10)
       ON CONFLICT (provider_event_id) DO UPDATE
         SET provider_event_id=EXCLUDED.provider_event_id
         WHERE store_guest_order_payment_events.order_id=EXCLUDED.order_id
           AND store_guest_order_payment_events.paystack_reference=EXCLUDED.paystack_reference
       RETURNING id,processing_status`,
      [orderId, `paystack:${reference}`, reference, eventType, transaction.amount,
        transaction.currency, transaction.customer?.email?.toLowerCase() ?? null,
        transaction.paid_at ?? null, transaction.requested_amount, transaction.fees],
    );
    const paymentEvent = eventResult.rows[0];
    if (!paymentEvent) throw new Error("paystack_payment_event_not_persisted");
    if (paymentEvent.processing_status === "processed") return "duplicate";
    if (paymentEvent.processing_status === "reconciliation_required") return "reconciliation_required";

    // Match the stock service lock order: products first, then reservations.
    const productIds = await tx.query<{ product_id: string }>(
      `SELECT product_id FROM public.store_guest_order_items
       WHERE order_id=$1::uuid ORDER BY product_id`,
      [orderId],
    );
    for (const row of productIds.rows) {
      await tx.query(`SELECT id FROM public.catalogue_products WHERE id=$1::uuid FOR UPDATE`, [row.product_id]);
    }
    const reservationRows = await tx.query<Reservation>(
      `SELECT r.id,r.product_id,r.status,r.expires_at,r.quantity
       FROM public.store_guest_order_items i
       JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
       WHERE i.order_id=$1::uuid ORDER BY r.product_id,r.id FOR UPDATE OF r`,
      [orderId],
    );
    const ready = isGuestOrderReadyForSettlement({
      status: order.status,
      paymentStatus: order.payment_status,
      stockCommitStatus: order.stock_commit_status,
      deliveryQuoteStatus: order.delivery_quote_status,
      subtotalKobo: Number(order.subtotal_kobo),
      deliveryTotalKobo: Number(order.delivery_total_kobo),
      grandTotalKobo: amount,
      deliveryQuoteExpiresAt: order.delivery_quote_expires_at,
    }, reservationRows.rows.map(row => ({ status: row.status, expiresAt: row.expires_at, quantity: row.quantity })));
    if (!ready || productIds.rows.length === 0 || reservationRows.rows.length !== productIds.rows.length) {
      const reason = order.delivery_quote_status !== "accepted" || !order.delivery_quote_expires_at
        || new Date(order.delivery_quote_expires_at).getTime() <= Date.now()
        ? "delivery_quote_expired"
        : productIds.rows.length === 0 || reservationRows.rows.length !== productIds.rows.length
          ? "stock_reservation_missing"
          : reservationRows.rows.some(row => row.status !== "reserved" || new Date(row.expires_at).getTime() <= Date.now())
            ? "stock_reservation_expired" : "stock_commit_conflict";
      const reconciled = await tx.query<{ id: string }>(
        `UPDATE public.store_guest_orders
         SET payment_status='paid',status='payment_reconciliation_required',
             paystack_amount_kobo=$4,paystack_fees_kobo=$5,paystack_paid_at=$6::timestamptz,
             payment_reconciliation_reason=$2,payment_reconciliation_required_at=now(),updated_at=now()
         WHERE id=$1::uuid AND paystack_reference=$3
           AND payment_status IN ('pending','processing')
           AND stock_commit_status IN ('pending','released')
           AND status IN ('awaiting_payment','expired','cancelled')
         RETURNING id`,
        [orderId, reason, reference, transaction.amount, transaction.fees, transaction.paid_at ?? null],
      );
      if (!reconciled.rows[0]) throw new Error("guest_order_reconciliation_state_conflict");
      await tx.query(
        `UPDATE public.store_guest_order_payment_events
         SET processing_status='reconciliation_required',processed_at=now()
         WHERE id=$1::uuid`,
        [paymentEvent.id],
      );
      await tx.query(
        `INSERT INTO public.store_guest_order_receipts (order_id,paystack_reference,recipient_email)
         VALUES ($1::uuid,$2,$3) ON CONFLICT (order_id) DO NOTHING`,
        [orderId, reference, order.customer_email],
      );
      return "reconciliation_required";
    }

    // Recheck expiry using the database clock while the reservation rows are locked.
    const liveReservations = await tx.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM public.catalogue_checkout_stock_reservations
       WHERE id = ANY($1::uuid[]) AND status='reserved' AND expires_at>now()`,
      [reservationRows.rows.map(row => row.id)],
    );
    if (Number(liveReservations.rows[0]?.count ?? 0) !== reservationRows.rows.length) {
      await tx.query(
        `UPDATE public.store_guest_orders
         SET payment_status='paid',status='payment_reconciliation_required',
             paystack_amount_kobo=$3,paystack_fees_kobo=$4,paystack_paid_at=$5::timestamptz,
             payment_reconciliation_reason='stock_reservation_expired',
             payment_reconciliation_required_at=now(),updated_at=now()
         WHERE id=$1::uuid AND paystack_reference=$2
           AND payment_status IN ('pending','processing')
           AND stock_commit_status IN ('pending','released')
           AND status='awaiting_payment'`,
        [orderId, reference, transaction.amount, transaction.fees, transaction.paid_at ?? null],
      );
      await tx.query(
        `UPDATE public.store_guest_order_payment_events
         SET processing_status='reconciliation_required',processed_at=now()
         WHERE id=$1::uuid`,
        [paymentEvent.id],
      );
      await tx.query(
        `INSERT INTO public.store_guest_order_receipts (order_id,paystack_reference,recipient_email)
         VALUES ($1::uuid,$2,$3) ON CONFLICT (order_id) DO NOTHING`,
        [orderId, reference, order.customer_email],
      );
      return "reconciliation_required";
    }

    const committed = await tx.query<{ id: string }>(
      `UPDATE public.catalogue_checkout_stock_reservations
       SET status='committed',updated_at=now()
       WHERE id = ANY($1::uuid[]) AND status='reserved'
       RETURNING id`,
      [reservationRows.rows.map(row => row.id)],
    );
    if (committed.rows.length !== reservationRows.rows.length) {
      throw new Error("stock_reservation_commit_incomplete");
    }
    const updated = await tx.query<{ id: string }>(
      `UPDATE public.store_guest_orders
       SET payment_status='paid',stock_commit_status='committed',status='paid',
           paystack_amount_kobo=$3,paystack_fees_kobo=$4,paystack_paid_at=$5::timestamptz,updated_at=now()
       WHERE id=$1::uuid AND paystack_reference=$2 AND payment_status IN ('pending','processing')
         AND stock_commit_status='pending' AND status='awaiting_payment'
       RETURNING id`,
      [orderId, reference, transaction.amount, transaction.fees, transaction.paid_at ?? null],
    );
    if (!updated.rows[0]) throw new Error("guest_order_payment_state_conflict");
    await tx.query(
      `UPDATE public.store_guest_order_payment_events
       SET processing_status='processed',processed_at=now()
       WHERE id=$1::uuid`,
      [paymentEvent.id],
    );
    await tx.query(
      `INSERT INTO public.store_guest_order_receipts (order_id,paystack_reference,recipient_email)
       VALUES ($1::uuid,$2,$3) ON CONFLICT (order_id) DO NOTHING`,
      [orderId, reference, order.customer_email],
    );
    return "paid";
  });
}


async function deliverGuestStoreReceipt(
  database: PaymentDatabase,
  reference: string,
  sender?: GuestStoreReceiptSender,
): Promise<void> {
  if (!sender) return;
  let receiptId: string | undefined;
  try {
    const claimed = await database.query<{ id: string; order_id: string; recipient_email: string }>(
      `UPDATE public.store_guest_order_receipts
       SET status='sending',attempts=attempts+1,updated_at=now()
       WHERE paystack_reference=$1 AND attempts<5
         AND ((status IN ('pending','failed') AND next_attempt_at<=now())
           OR (status='sending' AND updated_at<now()-interval '5 minutes'))
       RETURNING id,order_id,recipient_email`,
      [reference],
    );
    const outbox = claimed.rows[0];
    if (!outbox) return;
    receiptId = outbox.id;
    const result = await database.query<{
      order_id: string; order_number: string; customer_full_name: string; customer_phone: string;
      delivery_address: string; delivery_city: string; delivery_state: string;
      subtotal_kobo: string | number; delivery_total_kobo: string | number;
      paystack_fees_kobo: string | number; paystack_amount_kobo: string | number;
      paystack_paid_at: string | Date | null; paystack_reference: string;
      lines: Array<{ productName: string; quantity: number; unitPriceKobo: number; lineTotalKobo: number }>;
    }>(
      `SELECT o.id AS order_id,o.order_number,o.customer_full_name,o.customer_phone,
              o.delivery_address,o.delivery_city,o.delivery_state,o.subtotal_kobo,o.delivery_total_kobo,
              o.paystack_fees_kobo,o.paystack_amount_kobo,o.paystack_paid_at,o.paystack_reference,
              COALESCE(json_agg(json_build_object(
                'productName',i.product_name,'quantity',i.quantity,
                'unitPriceKobo',(i.unit_price*100)::bigint,'lineTotalKobo',i.line_total_kobo
              ) ORDER BY i.created_at) FILTER (WHERE i.id IS NOT NULL),'[]'::json) AS lines
       FROM public.store_guest_orders o
       LEFT JOIN public.store_guest_order_items i ON i.order_id=o.id
       WHERE o.id=$1::uuid AND o.paystack_reference=$2
         AND o.payment_status='paid' AND o.status IN ('paid','payment_reconciliation_required')
       GROUP BY o.id`,
      [outbox.order_id, reference],
    );
    const row = result.rows[0];
    if (!row || !row.paystack_amount_kobo) throw new Error("verified_receipt_order_unavailable");
    const receipt: GuestStoreReceipt = {
      orderId: row.order_id,
      orderNumber: row.order_number,
      recipient: outbox.recipient_email,
      customerName: row.customer_full_name,
      phone: row.customer_phone,
      deliveryAddress: row.delivery_address,
      deliveryCity: row.delivery_city,
      deliveryState: row.delivery_state,
      subtotalKobo: Number(row.subtotal_kobo),
      deliveryKobo: Number(row.delivery_total_kobo),
      paystackFeeKobo: Number(row.paystack_fees_kobo),
      chargedKobo: Number(row.paystack_amount_kobo),
      reference: row.paystack_reference,
      paidAt: row.paystack_paid_at ? new Date(row.paystack_paid_at).toISOString() : null,
      lines: row.lines,
    };
    const sent = await sender.send(receipt);
    await database.query(
      `UPDATE public.store_guest_order_receipts
       SET status='sent',provider_message_id=$2,last_error_code=NULL,sent_at=now(),updated_at=now()
       WHERE id=$1::uuid AND status='sending'`,
      [receiptId, sent.providerMessageId],
    );
  } catch {
    if (receiptId) {
      await database.query(
        `UPDATE public.store_guest_order_receipts
         SET status='failed',last_error_code='provider_delivery_failed',
             next_attempt_at=now()+interval '5 minutes',updated_at=now()
         WHERE id=$1::uuid AND status='sending'`,
        [receiptId],
      ).catch(() => undefined);
    }
  }
}

export function registerGuestPaystackRoutes(
  router: Router,
  database: PaymentDatabase | undefined,
  secretKey: string | undefined,
  webhookSecret: string | undefined,
  receiptSender?: GuestStoreReceiptSender,
): void {
  router.post("/guest-orders/:orderId/paystack/initialize", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = guestToken(req);
    const id = Uuid.safeParse(req.params.orderId);
    if (!token || !id.success) return fail(res, 404, "guest_order_not_found");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    if (!secretKey || secretKey.length < 30) return fail(res, 503, "paystack_not_configured_on_cloudflare");

    let order: PaymentOrder | null;
    let reference: string;
    let cachedAuthorizationUrl: string | null = null;
    let cachedAccessCode: string | null = null;
    try {
      const reserved = await database.transaction(async tx => {
        const current = await loadLockedOrder(tx, id.data, hashGuestToken(token));
        if (!current) throw Object.assign(new Error("guest_order_not_found"), { statusCode: 404 });
        if (current.status !== "awaiting_payment" || current.payment_status === "paid"
          || current.stock_commit_status !== "pending" || current.delivery_quote_status !== "accepted"
          || !current.delivery_quote_expires_at
          || new Date(current.delivery_quote_expires_at).getTime() <= Date.now()
          || !Number.isSafeInteger(Number(current.grand_total_kobo)) || Number(current.grand_total_kobo) <= 0) {
          throw Object.assign(new Error("guest_order_not_ready_for_payment"), { statusCode: 409 });
        }
        const holds = await tx.query<{ id: string }>(
          `SELECT r.id FROM public.store_guest_order_items i
           JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
           WHERE i.order_id=$1::uuid AND r.status='reserved' AND r.expires_at>now()
           FOR UPDATE OF r`, [id.data],
        );
        const count = await tx.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM public.store_guest_order_items WHERE order_id=$1::uuid`, [id.data],
        );
        if (Number(count.rows[0]?.count ?? 0) === 0 || holds.rows.length !== Number(count.rows[0]?.count ?? 0)) {
          throw Object.assign(new Error("guest_order_stock_reservations_expired"), { statusCode: 409 });
        }
        const nextReference = current.paystack_reference || `ARF${randomUUID().replaceAll("-", "").toUpperCase()}`;
        await tx.query(
          `UPDATE public.store_guest_orders
           SET paystack_reference=$2,payment_status='processing',updated_at=now()
           WHERE id=$1::uuid AND status='awaiting_payment' AND payment_status IN ('pending','processing')`,
          [id.data, nextReference],
        );
        return { order: current, reference: nextReference, authorizationUrl: current.paystack_authorization_url || null, accessCode: current.paystack_access_code || null };
      });
      order = reserved.order;
      reference = reserved.reference;
      cachedAuthorizationUrl = reserved.authorizationUrl;
      cachedAccessCode = reserved.accessCode;
    } catch (error) {
      const status = Number((error as { statusCode?: number })?.statusCode) || 503;
      const message = error instanceof Error ? error.message : "";
      return fail(res, status, ["guest_order_not_found","guest_order_not_ready_for_payment","guest_order_stock_reservations_expired"].includes(message) ? message : "paystack_temporarily_unavailable");
    }

    if (cachedAuthorizationUrl && cachedAccessCode) {
      return res.status(200).json({ authorization_url: cachedAuthorizationUrl, access_code: cachedAccessCode, reference });
    }
    try {
      const result = await initializePaystackTransaction({
        secretKey, email: order.customer_email, amountKobo: Number(order.grand_total_kobo),
        reference, callbackUrl: "https://arftech.com.ng/store.html?store_order=" + encodeURIComponent(id.data), 
      });
      await database.query(
        `UPDATE public.store_guest_orders SET paystack_access_code=$2,paystack_authorization_url=$3,updated_at=now()
         WHERE id=$1::uuid AND paystack_reference=$4 AND payment_status='processing'`,
        [id.data, result.access_code, result.authorization_url, reference],
      );
      return res.status(200).json({ authorization_url: result.authorization_url, access_code: result.access_code, reference });
    } catch (error) {
      await database.query(
        `UPDATE public.store_guest_orders SET updated_at=now()
         WHERE id=$1::uuid AND paystack_reference=$2 AND payment_status='processing'`,
        [id.data, reference],
      ).catch(() => undefined);
      return fail(res, 503, safePaystackError(error));
    }
  });

  router.post("/guest-orders/:orderId/paystack/verify", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = guestToken(req);
    const id = Uuid.safeParse(req.params.orderId);
    const body = VerifyBody.safeParse(req.body ?? {});
    if (!token || !id.success) return fail(res, 404, "guest_order_not_found");
    if (!body.success) return fail(res, 400, "invalid_paystack_verification_request");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    if (!secretKey || secretKey.length < 30) return fail(res, 503, "paystack_not_configured_on_cloudflare");
    try {
      const found = await database.query<PaymentOrder>(
        `SELECT id,status,payment_status,stock_commit_status,delivery_quote_status,
                subtotal_kobo,delivery_total_kobo,grand_total_kobo,delivery_quote_expires_at,
                customer_email,paystack_reference
         FROM public.store_guest_orders WHERE id=$1::uuid AND guest_token_hash=$2`,
        [id.data, hashGuestToken(token)],
      );
      const order = found.rows[0];
      if (!order || !order.paystack_reference || (body.data.reference && body.data.reference !== order.paystack_reference)) {
        return fail(res, 404, "guest_order_not_found");
      }
      const verified = await verifyPaystackTransaction({ secretKey, reference: order.paystack_reference });
      if (!isPaystackChargeForOrder(verified, {
        reference: order.paystack_reference, amountKobo: Number(order.grand_total_kobo), email: order.customer_email,
      })) return fail(res, 409, "paystack_transaction_not_confirmed");
      const result = await settleVerifiedCharge(database, id.data, order.paystack_reference,
        "server_verify", verified);
      if (result === "paid" || result === "duplicate") {
        await deliverGuestStoreReceipt(database, order.paystack_reference, receiptSender);
        return res.status(200).json({ status: "paid", reference: order.paystack_reference });
      }
      if (result === "reconciliation_required") {
        await deliverGuestStoreReceipt(database, order.paystack_reference, receiptSender);
        return res.status(202).json({ status: "payment_reconciliation_required", reference: order.paystack_reference });
      }
      return fail(res, 409, "paystack_transaction_not_confirmed");
    } catch {
      return fail(res, 503, "paystack_verification_temporarily_unavailable");
    }
  });

  router.post("/paystack/webhook", async (req: Request & { rawBody?: Buffer }, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!database || !webhookSecret || webhookSecret.length < 30 || !req.rawBody
      || !verifyPaystackWebhookSignature(req.rawBody, req.header("x-paystack-signature"), webhookSecret)) {
      return fail(res, 401, "invalid_paystack_webhook_signature");
    }
    const payload = req.body as { event?: unknown; data?: { reference?: unknown } } | undefined;
    if (!payload || payload.event !== "charge.success" || typeof payload.data?.reference !== "string") {
      return res.status(200).json({ received: true, ignored: true });
    }
    const reference = payload.data.reference;
    try {
      const found = await database.query<PaymentOrder>(
        `SELECT id,status,payment_status,stock_commit_status,delivery_quote_status,
                subtotal_kobo,delivery_total_kobo,grand_total_kobo,delivery_quote_expires_at,
                customer_email,paystack_reference
         FROM public.store_guest_orders WHERE paystack_reference=$1`,
        [reference],
      );
      const order = found.rows[0];
      if (!order) return res.status(200).json({ received: true, ignored: true });
      const verified = await verifyPaystackTransaction({ secretKey, reference });
      if (!isPaystackChargeForOrder(verified, {
        reference, amountKobo: Number(order.grand_total_kobo), email: order.customer_email,
      })) return fail(res, 409, "paystack_transaction_not_confirmed");
      const result = await settleVerifiedCharge(database, order.id, reference,
        "charge.success", verified);
      if (result === "paid" || result === "duplicate") {
        await deliverGuestStoreReceipt(database, reference, receiptSender);
        return res.status(200).json({ received: true, status: result });
      }
      if (result === "reconciliation_required") {
        await deliverGuestStoreReceipt(database, reference, receiptSender);
        return res.status(200).json({ received: true, status: "payment_reconciliation_required" });
      }
      return fail(res, 409, "paystack_transaction_not_confirmed");
    } catch {
      return fail(res, 503, "paystack_webhook_temporarily_unavailable");
    }
  });
}
