import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { z } from "zod";
import { registerGuestPaystackRoutes } from "./paystack-routes.js";
import type { GuestStoreReceiptSender } from "./receipt-email.js";
import type { DigitalServiceReceiptSender } from "./digital-service-receipt-email.js";
import { canonicalizeNigerianLga, canonicalizeNigerianState } from "./nigeria-state-lgas.js";

interface GuestTx {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface GuestDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: GuestTx) => Promise<T>): Promise<T>;
}

const Uuid = z.string().uuid();
const GuestToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const CheckoutSchema = z.object({
  paymentMethod: z.literal("paystack"),
  idempotencyKey: Uuid,
  items: z.array(z.object({
    productId: Uuid,
    quantity: z.number().int().min(1).max(100),
  }).strict()).min(1).max(20),
  customer: z.object({
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(24),
    email: z.string().trim().email().max(254),
  }).strict(),
  fulfilment: z.object({
    method: z.literal("delivery"),
    address: z.string().trim().min(5).max(220),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    lga: z.string().trim().min(2).max(100),
    postcode: z.string().trim().max(16).optional().default(""),
    deliveryNote: z.string().trim().max(220).optional().default(""),
  }).strict(),
}).strict().superRefine((value, context) => {
  const ids = value.items.map(item => item.productId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate_product_lines_not_allowed", path: ["items"] });
  }
  if (!canonicalizeNigerianState(value.fulfilment.state)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_delivery_state", path: ["fulfilment", "state"] });
  } else if (!canonicalizeNigerianLga(value.fulfilment.state, value.fulfilment.lga)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_delivery_lga", path: ["fulfilment", "lga"] });
  }
});

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
function toKobo(value: string): number {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) throw new Error("invalid_catalogue_price");
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole || "0") * 100n + BigInt((fraction + "00").slice(0, 2));
  if (amount <= 0n || amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("invalid_catalogue_price");
  return Number(amount);
}
function orderNumber(id: string): string {
  const day = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return "ARF-" + day + "-" + id.slice(0, 8).toUpperCase();
}
const InternalReceiptSchema = z.object({
  orderId: Uuid,
  receiptType: z.enum(["customer", "company"]),
  paymentMethod: z.enum(["paystack", "wallet"]),
  orderNumber: z.string().min(1).max(80),
  recipient: z.string().email().max(320),
  customerName: z.string().min(1).max(120),
  phone: z.string().max(40),
  deliveryAddress: z.string().max(240),
  deliveryCity: z.string().max(120),
  deliveryState: z.string().max(120),
  subtotalKobo: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  deliveryKobo: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  paystackFeeKobo: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  chargedKobo: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reference: z.string().min(1).max(120),
  paidAt: z.string().datetime().nullable(),
  lines: z.array(z.object({
    productName: z.string().min(1).max(240),
    quantity: z.number().int().positive().max(1000),
    unitPriceKobo: z.number().int().nonnegative(),
    lineTotalKobo: z.number().int().nonnegative(),
  }).strict()).min(1).max(100),
}).strict();

const InternalDigitalReceiptSchema = z.object({
  serviceOrderId: Uuid,
  serviceType: z.enum(["airtime", "data", "sme_data"]),
  receiptType: z.enum(["customer", "company"]),
  recipient: z.string().email().max(320),
  customerName: z.string().min(1).max(120),
  serviceName: z.string().min(1).max(160),
  network: z.enum(["MTN", "AIRTEL", "GLO", "9MOBILE"]),
  phone: z.string().regex(/^0[789][0-9]{9}$/),
  amountKobo: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reference: z.string().min(1).max(160),
  paidAt: z.string().datetime().nullable(),
}).strict();

function matchesOperationsSecret(expected: string | undefined, supplied: string | undefined): boolean {
  if (!expected || expected.length < 32 || !supplied || supplied.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(supplied, "utf8"));
}

function fail(res: express.Response, status: number, error: string) {
  return res.status(status).json({ error });
}

export function guestStoreRateLimitKey(req: Pick<express.Request, "ip" | "get">): string {
  const clientIp = req.ip ?? req.get("cf-connecting-ip") ??
    req.get("x-forwarded-for")?.split(",")[0]?.trim();
  // Worker-to-Worker service bindings may not provide a client IP.
  // Use a shared fallback instead of passing undefined to ipKeyGenerator.
  return clientIp ? ipKeyGenerator(clientIp) : "unknown";
}

export function createGuestStoreCheckoutRouter(database?: GuestDatabase, receiptSender?: GuestStoreReceiptSender, operationsSecret?: string, digitalReceiptSender?: DigitalServiceReceiptSender) {
  const router = express.Router();
  router.use(rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    keyGenerator: guestStoreRateLimitKey,
    legacyHeaders: false,
  }));
  // Private bridge from the customer-platform Worker. This route never reads
  // legacy store_guest_orders; it only sends a signed receipt payload supplied
  // by the customer-platform outbox.
  router.post("/internal/customer-platform-receipt", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!matchesOperationsSecret(operationsSecret, req.header("x-arftech-store-operations-secret"))) {
      return fail(res, 401, "invalid_internal_receipt_authorization");
    }
    if (!receiptSender) return fail(res, 503, "receipt_email_sender_not_configured");
    const parsed = InternalReceiptSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "invalid_internal_receipt_payload");
    const receipt = parsed.data;
    if ((receipt.receiptType === "company" && receipt.recipient.toLowerCase() !== "info@arftech.com.ng")
      || (receipt.receiptType === "customer" && receipt.recipient.toLowerCase() === "info@arftech.com.ng")
      || receipt.chargedKobo !== receipt.subtotalKobo + receipt.deliveryKobo + receipt.paystackFeeKobo
      || receipt.lines.reduce((sum, line) => sum + line.lineTotalKobo, 0) !== receipt.subtotalKobo) {
      return fail(res, 409, "internal_receipt_reconciliation_failed");
    }
    try {
      const sent = await receiptSender.send(receipt);
      return res.status(200).json({ status: "sent", providerMessageId: sent.providerMessageId });
    } catch (error) {
      const code = error instanceof Error && /^store_receipt_provider_rejected_[1-5][0-9]{2}$/.test(error.message)
        ? error.message : "store_receipt_delivery_failed";
      console.error("arftech_guest_store_receipt_email_failed", { receiptType: receipt.receiptType, code });
      return fail(res, 503, code);
    }
  });



  // Test-only receipt delivery probe. It creates no order and never touches a wallet.
  // The fixed receipt identity makes repeated requests idempotent at the Resend boundary.
  router.post("/internal/test-digital-receipt", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!matchesOperationsSecret(operationsSecret, req.header("x-arftech-store-operations-secret"))) {
      return fail(res, 401, "invalid_internal_receipt_authorization");
    }
    if (!digitalReceiptSender) return fail(res, 503, "digital_receipt_email_sender_not_configured");
    if (Object.keys(req.body ?? {}).length !== 0) return fail(res, 400, "test_receipt_does_not_accept_payload");
    const receipt = {
      serviceOrderId: "00000000-0000-4000-8000-000000000024",
      serviceType: "data" as const,
      receiptType: "company" as const,
      recipient: "info@arftech.com.ng",
      customerName: "ARFTECH team",
      serviceName: "TEST ONLY — Digital receipt delivery check",
      network: "MTN",
      phone: "08000000000",
      amountKobo: 100,
      reference: "ARFTECH-RECEIPT-TEST-NO-PURCHASE",
      paidAt: null,
      testOnly: true,
    };
    try {
      const sent = await digitalReceiptSender.send(receipt);
      return res.status(200).json({ status: "sent", testOnly: true, recipient: receipt.recipient, providerMessageId: sent.providerMessageId });
    } catch (error) {
      const code = error instanceof Error && /^digital_receipt_provider_rejected_[1-5][0-9]{2}$/.test(error.message)
        ? error.message : "digital_receipt_delivery_failed";
      console.error("arftech_digital_service_receipt_test_failed", { code });
      return fail(res, 503, code);
    }
  });

  // Separate internal contract for Airtime, regular Data and SME Data receipts.
  // Store receipt validation and templates above remain unchanged.
  router.post("/internal/customer-platform-digital-receipt", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!matchesOperationsSecret(operationsSecret, req.header("x-arftech-store-operations-secret"))) {
      return fail(res, 401, "invalid_internal_receipt_authorization");
    }
    if (!digitalReceiptSender) return fail(res, 503, "digital_receipt_email_sender_not_configured");
    const parsed = InternalDigitalReceiptSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "invalid_internal_digital_receipt_payload");
    const receipt = parsed.data;
    if ((receipt.receiptType === "company" && receipt.recipient.toLowerCase() !== "info@arftech.com.ng")
      || (receipt.receiptType === "customer" && receipt.recipient.toLowerCase() === "info@arftech.com.ng")) {
      return fail(res, 409, "internal_digital_receipt_recipient_rejected");
    }
    try {
      const sent = await digitalReceiptSender.send(receipt);
      return res.status(200).json({ status: "sent", providerMessageId: sent.providerMessageId });
    } catch (error) {
      const code = error instanceof Error && /^digital_receipt_provider_rejected_[1-5][0-9]{2}$/.test(error.message)
        ? error.message : "digital_receipt_delivery_failed";
      console.error("arftech_digital_service_receipt_email_failed", { receiptType: receipt.receiptType, serviceType: receipt.serviceType, code });
      return fail(res, 503, code);
    }
  });

  router.post("/guest-checkout", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const tokenResult = GuestToken.safeParse(req.header("x-guest-order-access") || "");
    const parsed = CheckoutSchema.safeParse(req.body);
    if (!tokenResult.success || !parsed.success) return fail(res, 400, "invalid_guest_checkout_request");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");

    const tokenHash = hashToken(tokenResult.data);
    const input = parsed.data;
    try {
      const order = await database.transaction(async tx => {
        const replay = await tx.query<{
          id: string; order_number: string; subtotal_kobo: string | number;
          customer_full_name: string; customer_phone: string; customer_email: string;
          delivery_address: string; delivery_city: string; delivery_state: string; delivery_lga: string;
        }>(
          `SELECT id,order_number,subtotal_kobo,customer_full_name,customer_phone,customer_email,
                  delivery_address,delivery_city,delivery_state,delivery_lga
           FROM public.store_guest_orders
           WHERE guest_token_hash=$1 AND idempotency_key=$2::uuid
           FOR UPDATE`,
          [tokenHash, input.idempotencyKey],
        );
        if (replay.rows[0]) {
          const existing = replay.rows[0];
          const sameDetails = existing.customer_full_name === input.customer.fullName
            && existing.customer_phone === input.customer.phone
            && existing.customer_email.toLowerCase() === input.customer.email.toLowerCase()
            && existing.delivery_address === input.fulfilment.address
            && existing.delivery_city === input.fulfilment.city
            && existing.delivery_state.toLowerCase() === input.fulfilment.state.toLowerCase()
            && String(existing.delivery_lga ?? "").toLowerCase() === input.fulfilment.lga.toLowerCase();
          const lines = await tx.query<{ product_id: string; quantity: number }>(
            `SELECT product_id,quantity FROM public.store_guest_order_items WHERE order_id=$1::uuid ORDER BY product_id`,
            [existing.id],
          );
          const requested = [...input.items].sort((a,b) => a.productId.localeCompare(b.productId));
          const recorded = [...lines.rows].sort((a,b) => a.product_id.localeCompare(b.product_id));
          const sameItems = requested.length === recorded.length
            && requested.every((item,index) => item.productId === recorded[index]?.product_id && item.quantity === Number(recorded[index]?.quantity));
          if (!sameDetails || !sameItems) throw Object.assign(new Error("guest_checkout_idempotency_conflict"), { statusCode: 409 });
          return { id: existing.id, order_number: existing.order_number, subtotal_kobo: Number(existing.subtotal_kobo), replayed: true };
        }

        const productIds = input.items.map(item => item.productId).sort();
        const lines: Array<{
          productId: string; productName: string; quantity: number; unitPrice: string;
          unitPriceKobo: number; lineTotalKobo: number; locationId: string;
          locationSnapshot: Record<string,unknown>;
        }> = [];
        for (const productId of productIds) {
          const requested = input.items.find(item => item.productId === productId)!;
          const lockedProduct = await tx.query<{id:string}>(
            `SELECT p.id FROM public.catalogue_products p
             JOIN public.organisations o ON o.id=p.organisation_id
             WHERE p.id=$1::uuid AND o.slug='arftech-limited' AND o.status='active'
               AND p.workflow_status='approved' AND p.is_published=true
               AND p.verified=true AND p.payment_enabled=true
             FOR UPDATE OF p`,
            [productId],
          );
          if (!lockedProduct.rows[0]) throw Object.assign(new Error("arftech_dispatch_location_unavailable"), { statusCode: 409 });
          const expired = await tx.query<{quantity:number;location_id:string|null}>(
            `UPDATE public.catalogue_checkout_stock_reservations
             SET status='expired',updated_at=now()
             WHERE product_id=$1::uuid AND status='reserved' AND expires_at<=now()
             RETURNING quantity,location_id`,
            [productId],
          );
          for (const reservation of expired.rows) {
            if (reservation.location_id) {
              await tx.query(
                `UPDATE public.catalogue_product_locations
                 SET stock_quantity=stock_quantity+$2,updated_at=now()
                 WHERE id=$1::uuid AND product_id=$3::uuid`,
                [reservation.location_id,Number(reservation.quantity),productId],
              );
            } else {
              await tx.query(
                `UPDATE public.catalogue_products SET stock_quantity=stock_quantity+$2,
                 availability='in_stock',updated_at=now() WHERE id=$1::uuid`,
                [productId,Number(reservation.quantity)],
              );
            }
          }
          const result = await tx.query<{
            id: string; name: string; specifications: Record<string, unknown> | null; unit_price: string; stock_quantity: number;
            location_id: string; state: string; city: string; stock_location: string; dispatch_point: string; free_shipping:boolean;
            free_shipping_country:string; free_shipping_scope:string; free_shipping_states:string[]; free_shipping_lgas:Record<string,string[]>; delivery_offers:Array<Record<string,unknown>>;
          }>(
            `SELECT p.id,p.name,p.specifications,l.unit_price::text AS unit_price,l.stock_quantity,
                    l.id AS location_id,l.state,l.city,l.stock_location,l.dispatch_point,l.free_shipping,
                    l.free_shipping_country,l.free_shipping_scope,l.free_shipping_states,l.free_shipping_lgas,l.delivery_offers
             FROM public.catalogue_products p
             JOIN public.organisations o ON o.id=p.organisation_id
             JOIN public.catalogue_product_locations l ON l.product_id=p.id
             WHERE p.id=$1::uuid AND o.slug='arftech-limited' AND o.status='active'
               AND p.workflow_status='approved' AND p.is_published=true
               AND p.verified=true AND p.payment_enabled=true
               AND l.is_active=true
               AND lower(l.state) IN ('fct','federal capital territory')
               AND (lower(l.city) IN ('zuba','gwagwalada','abuja','apo')
                    OR lower(l.stock_location) LIKE '%zuba%' OR lower(l.stock_location) LIKE '%gwagwalada%' OR lower(l.stock_location) LIKE '%apo%'
                    OR lower(l.dispatch_point) LIKE '%zuba%' OR lower(l.dispatch_point) LIKE '%gwagwalada%' OR lower(l.dispatch_point) LIKE '%apo%')
             ORDER BY
               CASE WHEN l.id='0e01296a-404a-4c1b-b27b-4c7e5471be42'::uuid THEN 0 ELSE 1 END,
               CASE WHEN l.free_shipping=true THEN 0 ELSE 1 END,
               l.stock_quantity DESC,l.id
             LIMIT 1 FOR UPDATE OF l`,
            [productId],
          );
          const product = result.rows[0];
          if (!product) throw Object.assign(new Error("arftech_dispatch_location_unavailable"), { statusCode: 409 });
          const specifications = product.specifications && typeof product.specifications === "object" ? product.specifications : {};
          const customerMinimumOrder = Number.isInteger(Number(specifications.customerMinimumOrder)) && Number(specifications.customerMinimumOrder) >= 1
            ? Number(specifications.customerMinimumOrder) : 1;
          if (requested.quantity < customerMinimumOrder) {
            throw Object.assign(new Error("minimum_order_quantity_not_met"), { statusCode: 400 });
          }
          const unitPriceKobo = toKobo(product.unit_price);
          if (!Number.isSafeInteger(Number(product.stock_quantity)) || Number(product.stock_quantity) < requested.quantity) {
            throw Object.assign(new Error("insufficient_stock"), { statusCode: 409 });
          }
          lines.push({
            productId, productName: product.name, quantity: requested.quantity, unitPrice: product.unit_price,
            unitPriceKobo, lineTotalKobo: unitPriceKobo * requested.quantity, locationId: product.location_id,
            locationSnapshot: { id: product.location_id, state: product.state, city: product.city, stockLocation: product.stock_location, dispatchPoint: product.dispatch_point, freeShipping: product.free_shipping, freeShippingCountry: product.free_shipping_country, freeShippingScope: product.free_shipping_scope, freeShippingStates: product.free_shipping_states || [], freeShippingLgas: product.free_shipping_lgas || {}, deliveryOffers: product.delivery_offers || [] },
          });
        }
        const subtotalKobo = lines.reduce((sum,line) => sum + line.lineTotalKobo, 0);
        if (!Number.isSafeInteger(subtotalKobo) || subtotalKobo <= 0) throw new Error("invalid_order_subtotal");
        const id = randomUUID();
        const number = orderNumber(id);
        await tx.query(
          `INSERT INTO public.store_guest_orders
           (id,order_number,guest_token_hash,idempotency_key,customer_full_name,customer_phone,customer_email,
            delivery_address,delivery_city,delivery_state,delivery_lga,delivery_postcode,delivery_note,subtotal_kobo)
           VALUES ($1::uuid,$2,$3,$4::uuid,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [id,number,tokenHash,input.idempotencyKey,input.customer.fullName,input.customer.phone,
            input.customer.email.toLowerCase(),input.fulfilment.address,input.fulfilment.city,
            canonicalizeNigerianState(input.fulfilment.state),canonicalizeNigerianLga(input.fulfilment.state,input.fulfilment.lga),input.fulfilment.postcode || null,input.fulfilment.deliveryNote || null,subtotalKobo],
        );
        for (const line of lines) {
          const reservationId = randomUUID();
          const reservationKey = createHash("sha256").update(id + ":" + line.productId).digest("hex");
          const expiresAt = new Date(Date.now() + 15 * 60_000);
          const stockDebit = await tx.query<{ id: string }>(
            `UPDATE public.catalogue_product_locations
             SET stock_quantity=stock_quantity-$2,updated_at=now()
             WHERE id=$1::uuid AND product_id=$3::uuid AND stock_quantity >= $2
             RETURNING id`,
            [line.locationId,line.quantity,line.productId],
          );
          if (!stockDebit.rows[0]) {
            throw Object.assign(new Error("insufficient_stock"), { statusCode: 409 });
          }
          await tx.query(
            `INSERT INTO public.catalogue_checkout_stock_reservations
             (id,product_id,order_reference,idempotency_key,customer_id,guest_token_hash,
              quantity,unit_price,product_name,status,expires_at,location_id,location_snapshot)
             VALUES ($1::uuid,$2::uuid,$3::uuid,$4,NULL,$5,$6,$7::numeric,$8,'reserved',$9,$10::uuid,$11::jsonb)`,
            [reservationId,line.productId,id,reservationKey,tokenHash,line.quantity,line.unitPrice,line.productName,expiresAt,line.locationId,JSON.stringify(line.locationSnapshot)],
          );
          await tx.query(
            `INSERT INTO public.store_guest_order_items
             (order_id,product_id,product_name,quantity,unit_price,line_total_kobo,reservation_reference)
             VALUES ($1::uuid,$2::uuid,$3,$4,$5::numeric,$6,$7::uuid)`,
            [id,line.productId,line.productName,line.quantity,line.unitPrice,line.lineTotalKobo,reservationId],
          );
        }
        return { id, order_number: number, subtotal_kobo: subtotalKobo, replayed: false };
      });
      return res.status(order.replayed ? 200 : 201).json({ order });
    } catch (error) {
      const status = Number((error as { statusCode?: number })?.statusCode) || 503;
      const message = error instanceof Error ? error.message : "guest_checkout_failed";
      const safe = ["guest_checkout_idempotency_conflict","arftech_dispatch_location_unavailable","insufficient_stock","minimum_order_quantity_not_met"].includes(message)
        ? message : "guest_checkout_temporarily_unavailable";
      return fail(res, status >= 400 && status < 500 ? status : 503, safe);
    }
  });

  router.get("/guest-orders/:orderId", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = GuestToken.safeParse(req.header("x-guest-order-access") || "");
    const id = Uuid.safeParse(req.params.orderId);
    if (!token.success || !id.success) return fail(res, 404, "guest_order_not_found");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    try {
      const found = await database.query<Record<string, unknown>>(
        `SELECT o.id,o.order_number,o.subtotal_kobo,o.delivery_total_kobo,o.grand_total_kobo,
                o.delivery_quote_status,o.delivery_quote_amount_kobo,o.delivery_quote_provider,o.delivery_quote_service_level,o.delivery_quote_window,
                o.delivery_quote_expires_at,o.payment_status,o.stock_commit_status,o.status,
                o.paystack_reference,o.paystack_amount_kobo,o.paystack_fees_kobo,o.paystack_paid_at,
                o.created_at,
                COALESCE((SELECT jsonb_agg(DISTINCT jsonb_build_object(
                  'country',r.location_snapshot->>'freeShippingCountry',
                  'scope',r.location_snapshot->>'freeShippingScope',
                  'states',r.location_snapshot->'freeShippingStates',
                  'lgas',r.location_snapshot->'freeShippingLgas'
                )) FROM public.store_guest_order_items coverage_item
                   JOIN public.catalogue_checkout_stock_reservations r ON r.id=coverage_item.reservation_reference
                   WHERE coverage_item.order_id=o.id AND r.location_snapshot->>'freeShipping'='true'),'[]'::jsonb) AS free_delivery_coverage,
                COALESCE(json_agg(json_build_object(
                  'product_name',i.product_name,'quantity',i.quantity,
                  'line_total_kobo',i.line_total_kobo
                ) ORDER BY i.created_at) FILTER (WHERE i.id IS NOT NULL),'[]'::json) AS items
         FROM public.store_guest_orders o
         LEFT JOIN public.store_guest_order_items i ON i.order_id=o.id
         WHERE o.id=$1::uuid AND o.guest_token_hash=$2
         GROUP BY o.id`,
        [id.data,hashToken(token.data)],
      );
      if (!found.rows[0]) return fail(res, 404, "guest_order_not_found");
      return res.status(200).json({ order: found.rows[0] });
    } catch { return fail(res, 503, "guest_order_temporarily_unavailable"); }
  });

  // Cancel an unpaid guest checkout and release only its still-reserved stock.
  // The order row is locked first so payment initialization cannot race cancellation.
  router.post("/guest-orders/:orderId/cancel", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = GuestToken.safeParse(req.header("x-guest-order-access") || "");
    const id = Uuid.safeParse(req.params.orderId);
    if (!token.success || !id.success) return fail(res, 404, "guest_order_not_found");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    try {
      const result = await database.transaction(async tx => {
        const locked = await tx.query<{
          id:string; status:string; payment_status:string; stock_commit_status:string;
          paystack_reference:string|null;
        }>(
          \`SELECT id,status,payment_status,stock_commit_status,paystack_reference
           FROM public.store_guest_orders
           WHERE id=$1::uuid AND guest_token_hash=$2
           FOR UPDATE\`,
          [id.data,hashToken(token.data)],
        );
        const order = locked.rows[0];
        if (!order) throw Object.assign(new Error("guest_order_not_found"),{statusCode:404});
        if (order.status === "cancelled" && order.stock_commit_status === "released") return {status:"cancelled"};
        if (!["awaiting_delivery_quote","awaiting_payment"].includes(order.status)
          || order.payment_status !== "pending" || order.stock_commit_status !== "pending"
          || order.paystack_reference) {
          throw Object.assign(new Error("guest_order_cannot_be_cancelled"),{statusCode:409});
        }
        const lines = await tx.query<{product_id:string}>(
          \`SELECT r.product_id
           FROM public.store_guest_order_items i
           JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
           WHERE i.order_id=$1::uuid
           ORDER BY r.product_id,r.id\`,
          [id.data],
        );
        const productIds = [...new Set(lines.rows.map(line=>line.product_id))].sort();
        for (const productId of productIds) {
          await tx.query(\`SELECT id FROM public.catalogue_products WHERE id=$1::uuid FOR UPDATE\`,[productId]);
        }
        const reservations = await tx.query<{
          id:string; product_id:string; quantity:number; location_id:string|null; status:string;
        }>(
          \`SELECT r.id,r.product_id,r.quantity,r.location_id,r.status
           FROM public.store_guest_order_items i
           JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
           WHERE i.order_id=$1::uuid
           ORDER BY r.product_id,r.id
           FOR UPDATE OF r\`,
          [id.data],
        );
        for (const reservation of reservations.rows) {
          if (reservation.status !== "reserved") continue;
          await tx.query(
            \`UPDATE public.catalogue_checkout_stock_reservations
             SET status='released',updated_at=now()
             WHERE id=$1::uuid AND status='reserved'\`,
            [reservation.id],
          );
          if (reservation.location_id) {
            await tx.query(
              \`UPDATE public.catalogue_product_locations
               SET stock_quantity=stock_quantity+$2,updated_at=now()
               WHERE id=$1::uuid AND product_id=$3::uuid\`,
              [reservation.location_id,Number(reservation.quantity),reservation.product_id],
            );
          } else {
            await tx.query(
              \`UPDATE public.catalogue_products
               SET stock_quantity=stock_quantity+$2,
                   availability=CASE WHEN stock_quantity+$2>0 THEN 'in_stock' ELSE 'out_of_stock' END,
                   updated_at=now()
               WHERE id=$1::uuid\`,
              [reservation.product_id,Number(reservation.quantity)],
            );
          }
        }
        await tx.query(
          \`UPDATE public.store_guest_orders
           SET status='cancelled',stock_commit_status='released',
               delivery_quote_status='expired',delivery_quote_amount_kobo=NULL,
               delivery_quote_provider=NULL,delivery_quote_service_level=NULL,
               delivery_quote_window=NULL,delivery_quote_expires_at=NULL,
               delivery_total_kobo=0,grand_total_kobo=0,updated_at=now()
           WHERE id=$1::uuid AND guest_token_hash=$2\`,
          [id.data,hashToken(token.data)],
        );
        return {status:"cancelled"};
      });
      return res.status(200).json(result);
    } catch (error) {
      const status = Number((error as {statusCode?:number})?.statusCode) || 503;
      const message = error instanceof Error ? error.message : "guest_order_cancellation_failed";
      return fail(res,status>=400&&status<500?status:503,
        ["guest_order_not_found","guest_order_cannot_be_cancelled"].includes(message)?message:"guest_order_cancellation_failed");
    }
  });

  router.post("/guest-orders/:orderId/delivery-quote/automatic", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = GuestToken.safeParse(req.header("x-guest-order-access") || "");
    const id = Uuid.safeParse(req.params.orderId);
    const service = z.object({ serviceLevel: z.enum(["fast", "normal"]) }).strict().safeParse(req.body);
    if (!token.success || !id.success || !service.success) return fail(res, 400, "invalid_delivery_quote_request");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    try {
      const quote = await database.transaction(async tx => {
        const orderResult = await tx.query<{
          id: string; status: string; delivery_state: string; delivery_city: string; delivery_lga: string | null;
          delivery_quote_status: string; payment_status: string; subtotal_kobo: string | number;
        }>(
          `SELECT id,status,delivery_state,delivery_city,delivery_lga,delivery_quote_status,payment_status,subtotal_kobo
           FROM public.store_guest_orders
           WHERE id=$1::uuid AND guest_token_hash=$2
           FOR UPDATE`,
          [id.data, hashToken(token.data)],
        );
        const order = orderResult.rows[0];
        if (!order) throw Object.assign(new Error("guest_order_not_found"), { statusCode: 404 });
        if (order.status !== "awaiting_delivery_quote" || order.payment_status !== "pending"
          || order.delivery_quote_status === "accepted") {
          throw Object.assign(new Error("guest_order_not_eligible_for_delivery_quote"), { statusCode: 409 });
        }
        // Eligibility is read only from the server-created stock reservation snapshots.
        // Every order line must be free-shipping eligible for the whole delivery to be free.
        const eligibility = await tx.query<{
          item_count: number; active_reservation_count: number; all_free_shipping: boolean | null;
          dispatch_state_count: number; dispatch_state: string | null; dispatch_lga: string | null;
          free_shipping_coverage: Array<Record<string,unknown>> | null; delivery_offer_sets: Array<Array<Record<string,unknown>>> | null;
        }>(
          `SELECT count(i.id)::int AS item_count,
                  count(r.id) FILTER (WHERE r.status='reserved' AND r.expires_at>now())::int AS active_reservation_count,
                  bool_and(
                    r.location_snapshot->>'freeShipping' = 'true'
                    AND lower(coalesce(r.location_snapshot->>'freeShippingCountry','')) = 'nigeria'
                    AND CASE r.location_snapshot->>'freeShippingScope'
                      WHEN 'country' THEN true
                      WHEN 'states' THEN EXISTS (
                        SELECT 1 FROM jsonb_array_elements_text(
                          coalesce(r.location_snapshot->'freeShippingStates','[]'::jsonb)) AS covered(state_name)
                        WHERE lower(trim(covered.state_name))=lower(trim($2)))
                      WHEN 'lgas' THEN EXISTS (
                        SELECT 1 FROM jsonb_each(
                          coalesce(r.location_snapshot->'freeShippingLgas','{}'::jsonb)) AS covered(state_name,lga_values)
                        WHERE lower(trim(covered.state_name))=lower(trim($2))
                          AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(covered.lga_values) AS covered_lga(lga_name)
                            WHERE lower(trim(covered_lga.lga_name))=lower(trim(coalesce($3,''))))
                      )
                      ELSE false
                    END
                  ) FILTER (WHERE r.id IS NOT NULL) AS all_free_shipping,
                  coalesce(jsonb_agg(DISTINCT jsonb_build_object(
                    'country',r.location_snapshot->>'freeShippingCountry',
                    'scope',r.location_snapshot->>'freeShippingScope',
                    'states',r.location_snapshot->'freeShippingStates',
                    'lgas',r.location_snapshot->'freeShippingLgas'
                  )) FILTER (WHERE r.id IS NOT NULL AND r.location_snapshot->>'freeShipping'='true'),'[]'::jsonb) AS free_shipping_coverage,
                   coalesce(jsonb_agg(coalesce(r.location_snapshot->'deliveryOffers','[]'::jsonb)) FILTER (WHERE r.id IS NOT NULL),'[]'::jsonb) AS delivery_offer_sets,
                  count(DISTINCT lower(trim(r.location_snapshot->>'state')))
                    FILTER (WHERE r.id IS NOT NULL AND nullif(trim(r.location_snapshot->>'state'),'') IS NOT NULL)::int AS dispatch_state_count,
                  min(trim(r.location_snapshot->>'state'))
                    FILTER (WHERE r.id IS NOT NULL AND nullif(trim(r.location_snapshot->>'state'),'') IS NOT NULL) AS dispatch_state,
                  min(trim(r.location_snapshot->>'city'))
                    FILTER (WHERE r.id IS NOT NULL AND nullif(trim(r.location_snapshot->>'city'),'') IS NOT NULL) AS dispatch_lga
           FROM public.store_guest_order_items i
           LEFT JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
           WHERE i.order_id=$1::uuid`,
          [id.data, order.delivery_state, order.delivery_lga || ""],
        );
        const eligibilityRow = eligibility.rows[0];
        if (!eligibilityRow || eligibilityRow.item_count < 1
          || eligibilityRow.active_reservation_count !== eligibilityRow.item_count) {
          throw Object.assign(new Error("guest_order_stock_reservations_expired"), { statusCode: 409 });
        }
        let amount = 0;
        let deliveryWindow: string | null = null;
        const normalizeState = (value: unknown) => {
          const normalized = String(value || "").trim().toLowerCase();
          return normalized === "fct" || normalized === "federal capital territory" ? "fct" : normalized;
        };
        const destinationState = normalizeState(order.delivery_state);
        const destinationLga = String(order.delivery_lga || "").trim().toLowerCase();
        const offerSets = Array.isArray(eligibilityRow.delivery_offer_sets) ? eligibilityRow.delivery_offer_sets : [];
        const matches = (offer: Record<string,unknown>) => {
          if (offer.enabled === false || String(offer.country || "Nigeria").toLowerCase() !== "nigeria") return false;
          const scope = String(offer.scope || "");
          if (scope === "country") return true;
          if (scope === "states") return Array.isArray(offer.states) && offer.states.some(state => normalizeState(state) === destinationState);
          if (scope === "lgas") {
            const lgas = offer.lgas && typeof offer.lgas === "object" ? offer.lgas as Record<string,unknown> : {};
            const stateKey = Object.keys(lgas).find(state => normalizeState(state) === destinationState);
            const values = stateKey && Array.isArray(lgas[stateKey]) ? lgas[stateKey] as unknown[] : [];
            return values.some(lga => String(lga).trim().toLowerCase() === destinationLga);
          }
          return false;
        };
        const perLine = offerSets.map(set => Array.isArray(set) ? set : []);
        const allFreeOffer = perLine.length === eligibilityRow.item_count && perLine.every(set =>
          set.some(offer => offer.serviceLevel === "free" && matches(offer)));
        if (service.data.serviceLevel === "normal" && (eligibilityRow.all_free_shipping === true || allFreeOffer)) {
          amount = 0;
          if (allFreeOffer) {
            const windows = perLine.map(set => set.find(offer => offer.serviceLevel === "free" && matches(offer))?.deliveryWindow)
              .filter((window): window is string => typeof window === "string" && window.length > 0);
            deliveryWindow = [...new Set(windows)].join(" / ") || null;
          }
        } else {
          const matchedOffers = perLine.map(set => set.find(offer => offer.serviceLevel === service.data.serviceLevel && matches(offer)));
          const configuredOfferCount = perLine.filter(set => set.some(offer => offer.serviceLevel === service.data.serviceLevel && offer.enabled !== false)).length;
          if (matchedOffers.every(Boolean) && matchedOffers.length === eligibilityRow.item_count) {
            amount = matchedOffers.reduce((sum, offer) => {
              const fee = Number(offer!.feeKobo);
              if (!Number.isSafeInteger(fee) || fee <= 0) throw Object.assign(new Error("delivery_rates_unavailable"), { statusCode: 409 });
              return sum + fee;
            }, 0);
            const windows = matchedOffers.map(offer => offer?.deliveryWindow)
              .filter((window): window is string => typeof window === "string" && window.length > 0);
            deliveryWindow = [...new Set(windows)].join(" / ") || null;
          } else if (configuredOfferCount > 0 || service.data.serviceLevel === "fast") {
            throw Object.assign(new Error("delivery_rates_unavailable"), { statusCode: 409 });
          } else {
            if (service.data.serviceLevel !== "normal" || eligibilityRow.dispatch_state_count !== 1 || !eligibilityRow.dispatch_state) {
              throw Object.assign(new Error("delivery_rates_unavailable"), { statusCode: 409 });
            }
            const rateResult = await tx.query<{ amount_kobo: string | number }>(
              `SELECT amount_kobo FROM public.store_delivery_state_rates
               WHERE is_active=true AND service_level='normal'
                 AND lower(trim(dispatch_state))=lower(trim($1))
                 AND lower(trim(destination_state))=lower(trim($2))
                 AND (dispatch_lga IS NULL OR lower(trim(dispatch_lga))=lower(trim($3)))
                 AND (destination_lga IS NULL OR lower(trim(destination_lga))=lower(trim($4)))
               ORDER BY (dispatch_lga IS NOT NULL)::int + (destination_lga IS NOT NULL)::int DESC LIMIT 1`,
              [eligibilityRow.dispatch_state, order.delivery_state, eligibilityRow.dispatch_lga || "", order.delivery_lga || ""],
            );
            const rate = rateResult.rows[0];
            if (!rate || !Number.isSafeInteger(Number(rate.amount_kobo)) || Number(rate.amount_kobo) <= 0) throw Object.assign(new Error("delivery_rates_unavailable"), { statusCode: 409 });
            amount = Number(rate.amount_kobo);
          }
        }
        const expiresAt = new Date(Date.now() + 15 * 60_000);
        await tx.query(
          `UPDATE public.store_guest_orders
           SET delivery_quote_status='quoted',delivery_quote_amount_kobo=$2,
               delivery_quote_provider='ARFTECH delivery',delivery_quote_service_level=$4,
               delivery_quote_expires_at=$3,delivery_quote_window=$5,updated_at=now()
           WHERE id=$1::uuid`,
          [id.data, amount, expiresAt, service.data.serviceLevel, deliveryWindow],
        );
        return { amount_kobo: amount, currency: "NGN", service_level: service.data.serviceLevel,
          provider: "ARFTECH delivery", delivery_window: deliveryWindow, expires_at: expiresAt.toISOString(),
          free_delivery_eligible: eligibilityRow.all_free_shipping === true || allFreeOffer,
          free_delivery_coverage: eligibilityRow.free_shipping_coverage || [] };
      });
      return res.status(200).json({ quote });
    } catch (error) {
      const message = error instanceof Error ? error.message : "delivery_quote_failed";
      const status = Number((error as { statusCode?: number })?.statusCode) || 503;
      const safe = ["guest_order_not_found","guest_order_not_eligible_for_delivery_quote","guest_order_stock_reservations_expired","delivery_rates_unavailable"].includes(message)
        ? message : "delivery_quote_temporarily_unavailable";
      return fail(res, status >= 400 && status < 500 ? status : 503, safe);
    }
  });

  router.post("/guest-orders/:orderId", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const token = GuestToken.safeParse(req.header("x-guest-order-access") || "");
    const id = Uuid.safeParse(req.params.orderId);
    const accepted = z.object({ accept: z.literal(true) }).strict().safeParse(req.body);
    if (!token.success || !id.success || !accepted.success) return fail(res, 400, "invalid_delivery_quote_acceptance");
    if (!database) return fail(res, 503, "guest_checkout_database_unavailable");
    try {
      const order = await database.transaction(async tx => {
        const locked = await tx.query<{
          id: string; status: string; payment_status: string; delivery_quote_status: string;
          delivery_quote_amount_kobo: string | number | null; delivery_quote_expires_at: string | Date | null;
          subtotal_kobo: string | number; stock_commit_status: string;
        }>(
          `SELECT id,status,payment_status,delivery_quote_status,delivery_quote_amount_kobo,
                  delivery_quote_expires_at,subtotal_kobo,stock_commit_status
           FROM public.store_guest_orders
           WHERE id=$1::uuid AND guest_token_hash=$2
           FOR UPDATE`,
          [id.data, hashToken(token.data)],
        );
        const current = locked.rows[0];
        if (!current) throw Object.assign(new Error("guest_order_not_found"), { statusCode: 404 });
        const quoteExpiry = current.delivery_quote_expires_at
          ? new Date(current.delivery_quote_expires_at).getTime() : Number.NaN;
        const quoteAmount = Number(current.delivery_quote_amount_kobo);
        const subtotal = Number(current.subtotal_kobo);
        if (current.status !== "awaiting_delivery_quote" || current.payment_status !== "pending"
          || current.stock_commit_status !== "pending" || current.delivery_quote_status !== "quoted"
          || !Number.isFinite(quoteExpiry) || quoteExpiry <= Date.now()
          || !Number.isSafeInteger(quoteAmount) || quoteAmount < 0
          || !Number.isSafeInteger(subtotal) || subtotal <= 0
          || !Number.isSafeInteger(subtotal + quoteAmount)) {
          throw Object.assign(new Error("delivery_quote_not_acceptable"), { statusCode: 409 });
        }
        const reservations = await tx.query<{ id: string }>(
          `SELECT r.id
           FROM public.store_guest_order_items i
           JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
           WHERE i.order_id=$1::uuid AND r.status='reserved' AND r.expires_at>now()
           FOR UPDATE OF r`,
          [id.data],
        );
        const itemCount = await tx.query<{ count: string | number }>(
          `SELECT count(*)::int AS count FROM public.store_guest_order_items WHERE order_id=$1::uuid`,
          [id.data],
        );
        if (Number(itemCount.rows[0]?.count ?? 0) === 0
          || reservations.rows.length !== Number(itemCount.rows[0]?.count ?? 0)) {
          throw Object.assign(new Error("guest_order_stock_reservations_expired"), { statusCode: 409 });
        }
        if (quoteAmount === 0) {
          // Revalidate the trusted entitlement at acceptance, not only when the quote was created.
          // Reservation rows are already locked above; every order line must still be free-shipping eligible.
          const freeShipping = await tx.query<{
            item_count: number; active_reservation_count: number; all_free_shipping: boolean | null;
          }>(
            `SELECT count(i.id)::int AS item_count,
                    count(r.id) FILTER (WHERE r.status='reserved' AND r.expires_at>now())::int AS active_reservation_count,
                    bool_and(r.location_snapshot->>'freeShipping' = 'true')
                      FILTER (WHERE r.id IS NOT NULL) AS all_free_shipping
             FROM public.store_guest_order_items i
             LEFT JOIN public.catalogue_checkout_stock_reservations r ON r.id=i.reservation_reference
             WHERE i.order_id=$1::uuid`,
            [id.data],
          );
          const eligibility = freeShipping.rows[0];
          if (!eligibility
            || eligibility.item_count < 1
            || eligibility.active_reservation_count !== eligibility.item_count
            || eligibility.all_free_shipping !== true) {
            throw Object.assign(new Error("guest_order_free_shipping_entitlement_invalid"), { statusCode: 409 });
          }
        }
        const updated = await tx.query<{ id: string; grand_total_kobo: string | number }>(
          `UPDATE public.store_guest_orders
           SET delivery_quote_status='accepted',delivery_total_kobo=$2,
               grand_total_kobo=subtotal_kobo+$2,status='awaiting_payment',updated_at=now()
           WHERE id=$1::uuid AND status='awaiting_delivery_quote'
             AND payment_status='pending' AND stock_commit_status='pending'
           RETURNING id,grand_total_kobo`,
          [id.data, quoteAmount],
        );
        if (!updated.rows[0]) throw Object.assign(new Error("delivery_quote_not_acceptable"), { statusCode: 409 });
        return { id: updated.rows[0].id, grand_total_kobo: Number(updated.rows[0].grand_total_kobo), currency: "NGN" };
      });
      return res.status(200).json({ order });
    } catch (error) {
      const message = error instanceof Error ? error.message : "delivery_quote_acceptance_failed";
      const status = Number((error as { statusCode?: number })?.statusCode) || 503;
      const safe = ["guest_order_not_found", "delivery_quote_not_acceptable", "guest_order_stock_reservations_expired", "guest_order_free_shipping_entitlement_invalid"].includes(message)
        ? message : "delivery_quote_acceptance_temporarily_unavailable";
      return fail(res, status >= 400 && status < 500 ? status : 503, safe);
    }
  });

  registerGuestPaystackRoutes(
    router,
    database,
    process.env.PAYSTACK_SECRET_KEY,
    process.env.PAYSTACK_WEBHOOK_SECRET,
    receiptSender,
  );

  return router;
}
