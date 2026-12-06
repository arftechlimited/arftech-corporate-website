import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { RequestHandler } from "express";

interface StockTransaction {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface StockDatabase {
  transaction<T>(work: (tx: StockTransaction) => Promise<T>): Promise<T>;
}
const UUID = z.string().uuid();
const reserveSchema = z.object({
  action: z.literal("reserve"),
  productId: UUID,
  orderReference: z.string().trim().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/),
  idempotencyKey: z.string().trim().min(16).max(200),
  quantity: z.number().int().min(1).max(100),
}).strict();
const transitionSchema = z.object({
  action: z.enum(["commit", "release"]),
  reservationReference: UUID,
}).strict();

function safeSecretEqual(expected: string, supplied: string | undefined): boolean {
  if (!supplied || expected.length < 32) return false;
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(supplied, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Internal-only stock API. The shared secret is compared in constant time;
 * the guest capability is represented only by its SHA-256 hash in the ledger.
 */
export function createInternalStockReservationsRouter(
  db: StockDatabase | undefined,
  sharedSecret: string | undefined,
  organisationSlug = "arftech-limited",
): RequestHandler {
  const router = Router();
  router.post("/stock/reservations", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!sharedSecret || sharedSecret.length < 32 ||
        !safeSecretEqual(sharedSecret, req.header("x-arftech-stock-service-secret"))) {
      res.status(401).json({ error: "internal_service_unauthorized" });
      return;
    }
    if (!db) { res.status(503).json({ error: "stock_service_unavailable" }); return; }

    const action = req.body?.action;
    if (action === "reserve") {
      const parsed = reserveSchema.safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: "invalid_reservation_request" }); return; }
      try {
        const result = await db.transaction(async tx => {
          const organisation = await tx.query<{ id: string }>(
            "SELECT id FROM organisations WHERE slug=$1 AND status='active' LIMIT 1",
            [organisationSlug],
          );
          const organisationId = organisation.rows[0]?.id;
          if (!organisationId) throw new Error("stock_organisation_unavailable");

          const product = await tx.query<{
            id: string; stock_quantity: number; price: string | null;
          }>(
            `SELECT id, stock_quantity, price::text AS price
             FROM catalogue_products
             WHERE id=$1::uuid AND organisation_id=$2::uuid
               AND workflow_status='approved' AND is_published=true
               AND verified=true AND payment_enabled=true
             FOR UPDATE`,
            [parsed.data.productId, organisationId],
          );
          const row = product.rows[0];
          if (!row || !row.price || !/^\d+(\.\d{1,2})?$/.test(row.price) || Number(row.price) <= 0) {
            throw new Error("stock_product_not_purchasable");
          }

          // Expiry is applied while holding the product lock, so concurrent
          // reservations for this product see a consistent available count.
          await tx.query(
            `UPDATE catalogue_stock_reservations
             SET status='expired', updated_at=now()
             WHERE product_id=$1::uuid AND organisation_id=$2::uuid
               AND status='reserved' AND expires_at <= now()`,
            [row.id, organisationId],
          );

          const owner = parsed.data.idempotencyKey.startsWith("guest:")
            ? { customerId: null, guestHash: parsed.data.idempotencyKey.slice(6) }
            : { customerId: null, guestHash: parsed.data.idempotencyKey.slice(6) };
          // The platform API supplies a pre-hashed guest capability in the
          // idempotency key namespace: guest:<64 lowercase hex chars>:<key>.
          const guestMatch = /^guest:([0-9a-f]{64}):(.+)$/.exec(parsed.data.idempotencyKey);
          if (!guestMatch) throw new Error("guest_reservation_capability_required");
          const guestHash = guestMatch[1]!;
          const idempotency = guestMatch[2]!;
          const existing = await tx.query<{
            id: string; status: string; expires_at: Date | string; unit_price: string;
          }>(
            `SELECT id,status,expires_at,unit_price::text AS unit_price
             FROM catalogue_stock_reservations
             WHERE guest_token_hash=$1 AND checkout_idempotency_key=$2
               AND product_id=$3::uuid AND order_reference=$4
             LIMIT 1`,
            [guestHash, idempotency, row.id, parsed.data.orderReference],
          );
          if (existing.rows[0]) {
            const prior = existing.rows[0];
            if (prior.status !== "reserved" || new Date(prior.expires_at).getTime() <= Date.now()) {
              throw new Error("stock_reservation_no_longer_active");
            }
            return { reservationReference: prior.id, status: "reserved", unitPrice: prior.unit_price, expiresAt: new Date(prior.expires_at).toISOString() };
          }

          const active = await tx.query<{ reserved: string }>(
            `SELECT COALESCE(SUM(quantity),0)::text AS reserved
             FROM catalogue_stock_reservations
             WHERE product_id=$1::uuid AND organisation_id=$2::uuid
               AND status='reserved' AND expires_at > now()`,
            [row.id, organisationId],
          );
          const available = Number(row.stock_quantity) - Number(active.rows[0]?.reserved ?? 0);
          if (available < parsed.data.quantity) throw new Error("insufficient_stock");

          const inserted = await tx.query<{ id: string; expires_at: Date | string }>(
            `INSERT INTO catalogue_stock_reservations
             (organisation_id,product_id,customer_id,guest_token_hash,order_reference,
              checkout_idempotency_key,quantity,unit_price,currency,status,expires_at)
             VALUES ($1::uuid,$2::uuid,NULL,$3,$4,$5,$6,$7::numeric,'NGN','reserved',now()+interval '15 minutes')
             RETURNING id,expires_at`,
            [organisationId, row.id, guestHash, parsed.data.orderReference, idempotency, parsed.data.quantity, row.price],
          );
          const saved = inserted.rows[0];
          if (!saved) throw new Error("stock_reservation_failed");
          return { reservationReference: saved.id, status: "reserved", unitPrice: row.price, expiresAt: new Date(saved.expires_at).toISOString() };
        });
        res.status(200).json(result);
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        const statuses: Record<string, number> = {
          stock_organisation_unavailable: 503,
          stock_product_not_purchasable: 409,
          guest_reservation_capability_required: 400,
          stock_reservation_no_longer_active: 409,
          insufficient_stock: 409,
        };
        res.status(statuses[code] ?? 503).json({ error: statuses[code] ? code : "stock_reservation_temporarily_unavailable" });
      }
      return;
    }

    const parsed = transitionSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "invalid_reservation_transition" }); return; }
    try {
      const result = await db.transaction(async tx => {
        const reservation = await tx.query<{
          id: string; product_id: string; organisation_id: string; quantity: number;
          status: string; expires_at: Date | string;
        }>(
          `SELECT id,product_id,organisation_id,quantity,status,expires_at
           FROM catalogue_stock_reservations WHERE id=$1::uuid FOR UPDATE`,
          [parsed.data.reservationReference],
        );
        const row = reservation.rows[0];
        if (!row) throw new Error("stock_reservation_not_found");
        if (row.status === (parsed.data.action === "commit" ? "committed" : "released")) {
          return { reservationReference: row.id, status: row.status };
        }
        if (row.status !== "reserved") throw new Error("stock_reservation_not_active");
        if (new Date(row.expires_at).getTime() <= Date.now()) {
          await tx.query("UPDATE catalogue_stock_reservations SET status='expired',updated_at=now() WHERE id=$1::uuid", [row.id]);
          throw new Error("stock_reservation_expired");
        }
        if (parsed.data.action === "commit") {
          const updated = await tx.query<{ id: string }>(
            `UPDATE catalogue_products
             SET stock_quantity=stock_quantity-$3::integer,
                 availability=CASE WHEN stock_quantity-$3::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
                 updated_at=now()
             WHERE id=$1::uuid AND organisation_id=$2::uuid AND stock_quantity >= $3::integer
             RETURNING id`,
            [row.product_id, row.organisation_id, row.quantity],
          );
          if (!updated.rows[0]) throw new Error("stock_commit_conflict");
          await tx.query(
            "UPDATE catalogue_stock_reservations SET status='committed',committed_at=now(),updated_at=now() WHERE id=$1::uuid",
            [row.id],
          );
          return { reservationReference: row.id, status: "committed" };
        }
        await tx.query(
          "UPDATE catalogue_stock_reservations SET status='released',released_at=now(),updated_at=now() WHERE id=$1::uuid",
          [row.id],
        );
        return { reservationReference: row.id, status: "released" };
      });
      res.status(200).json(result);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const statuses: Record<string, number> = {
        stock_reservation_not_found: 404,
        stock_reservation_not_active: 409,
        stock_reservation_expired: 409,
        stock_commit_conflict: 409,
      };
      res.status(statuses[code] ?? 503).json({ error: statuses[code] ? code : "stock_reservation_transition_failed" });
    }
  });
  return router;
}
