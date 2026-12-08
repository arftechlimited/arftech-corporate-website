import { randomUUID, timingSafeEqual } from "node:crypto";
import express from "express";
import { z } from "zod";

// Keep the production Worker aligned with the location-aware guest checkout contract.

interface StockTx {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface StockDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
  transaction<T>(work: (tx: StockTx) => Promise<T>): Promise<T>;
}
const Uuid = z.string().uuid();
const ReserveSchema = z.object({
  action: z.literal("reserve"),
  productId: Uuid,
  orderReference: Uuid,
  idempotencyKey: z.string().regex(/^[0-9a-f]{64}$/),
  quantity: z.number().int().min(1).max(100000),
  locationId: Uuid.optional(),
  customerId: z.string().min(1).max(200).optional(),
  guestTokenHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
}).strict().superRefine((value, context) => {
  const hasCustomer = typeof value.customerId === "string";
  const hasGuestToken = typeof value.guestTokenHash === "string";
  if (hasCustomer === hasGuestToken || (hasGuestToken && value.locationId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "exactly_one_customer_or_guest_identity_required",
      path: ["customerId"],
    });
  }
});
const ReferenceSchema = z.object({
  action: z.enum(["commit", "release", "extend"]),
  reservationReference: Uuid,
}).strict();

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
async function restoreReservedStock(tx: StockTx, productId: string, rows: Array<{quantity:number; location_id:string|null}>): Promise<void> {
  const legacy = rows.filter(row => !row.location_id).reduce((n,row) => n + Number(row.quantity), 0);
  if (legacy) await tx.query(`UPDATE public.catalogue_products SET stock_quantity=stock_quantity+$2, availability=CASE WHEN stock_quantity+$2>0 THEN 'in_stock' ELSE 'out_of_stock' END, updated_at=now() WHERE id=$1::uuid`, [productId,legacy]);
  const byLocation = new Map<string,number>();
  for (const row of rows) if (row.location_id) byLocation.set(row.location_id,(byLocation.get(row.location_id)||0)+Number(row.quantity));
  for (const [locationId,quantity] of byLocation) await tx.query(`UPDATE public.catalogue_product_locations SET stock_quantity=stock_quantity+$2,updated_at=now() WHERE id=$1::uuid AND product_id=$3::uuid`,[locationId,quantity,productId]);
}
function replyError(res: express.Response, status: number, error: string) {
  res.status(status).json({ error });
}

export function createCatalogueStockReservationRouter(
  db: StockDatabase | undefined,
  configuredSecret: string | undefined,
) {
  const router = express.Router();
  const secret = configuredSecret?.trim() || "";
  router.get("/products/:productId/locations", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const supplied = req.header("x-arftech-stock-service-secret") || "";
    if (secret.length < 32 || !sameSecret(supplied, secret)) {
      replyError(res, 401, "stock_service_unauthorized"); return;
    }
    if (!db) { replyError(res, 503, "stock_service_unavailable"); return; }
    const productId = String(req.params.productId || "");
    if (!Uuid.safeParse(productId).success) { replyError(res, 400, "invalid_product_id"); return; }
    try {
      const result = await db.query<{
        id:string; state:string; city:string; stock_location:string; dispatch_point:string;
        unit_price:string; stock_quantity:number;
      }>(
        `SELECT l.id,l.state,l.city,l.stock_location,l.dispatch_point,
                l.unit_price::text AS unit_price,l.stock_quantity
         FROM public.catalogue_product_locations l
         JOIN public.catalogue_products p ON p.id=l.product_id
         JOIN public.organisations o ON o.id=p.organisation_id
         WHERE l.product_id=$1::uuid AND l.is_active=true AND l.stock_quantity>0
           AND o.slug='arftech-limited' AND o.status='active'
           AND p.workflow_status='approved' AND p.is_published=true
           AND p.verified=true AND p.payment_enabled=true
         ORDER BY l.state,l.city,l.stock_location`,
        [productId],
      );
      res.status(200).json({ locations: result.rows.map(row => ({
        id:row.id,state:row.state,city:row.city,stockLocation:row.stock_location,
        dispatchPoint:row.dispatch_point,unitPrice:row.unit_price,stockQuantity:Number(row.stock_quantity),
      })) });
    } catch {
      replyError(res, 503, "product_locations_temporarily_unavailable");
    }
  });

  router.post("/reservations", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const supplied = req.header("x-arftech-stock-service-secret") || "";
    if (secret.length < 32 || !sameSecret(supplied, secret)) {
      replyError(res, 401, "stock_service_unauthorized"); return;
    }
    if (!db) { replyError(res, 503, "stock_service_unavailable"); return; }
    const action = req.body?.action;
    if (action === "reserve") {
      const parsed = ReserveSchema.safeParse(req.body);
      if (!parsed.success) { replyError(res, 400, "invalid_stock_reservation_request"); return; }
      try {
        const result = await db.transaction(async tx => {
          const input = parsed.data;
          const productResult = await tx.query<{
            id: string; name: string; price: string; stock_quantity: number;
          }>(
            `SELECT p.id,p.name,p.price::text AS price,p.stock_quantity
             FROM public.catalogue_products p
             JOIN public.organisations o ON o.id=p.organisation_id
             WHERE p.id=$1::uuid AND o.slug='arftech-limited' AND o.status='active'
               AND p.workflow_status='approved' AND p.is_published=true
               AND p.verified=true AND p.payment_enabled=true
             FOR UPDATE OF p`,
            [input.productId],
          );
          const product = productResult.rows[0];
          if (!product || product.price === null || !Number.isFinite(Number(product.price)) || Number(product.price) <= 0) throw Object.assign(new Error("product_unavailable"), { statusCode: 404 });
          let releasedReplay: { id:string; product_name:string; unit_price:string; location_id:string|null; location_snapshot:Record<string,string>|null } | null = null;
          let expiredReplay = false;
          // Resolve an idempotent retry before checking remaining stock. The first
          // reservation may already have consumed the final unit even if its HTTP
          // response was lost; replay must return that reservation, not fail stock.
          const replay = await tx.query<{
            id: string; order_reference: string; quantity: number; customer_id: string | null;
            guest_token_hash: string | null; status: string; expires_at: Date | string;
            product_name: string; unit_price: string; location_id:string|null; location_snapshot:Record<string,string>|null;
          }>(
            `SELECT id,order_reference,quantity,customer_id,guest_token_hash,status,expires_at,
                    product_name,unit_price::text AS unit_price,location_id,location_snapshot
             FROM public.catalogue_checkout_stock_reservations
             WHERE product_id=$1::uuid AND idempotency_key=$2
             FOR UPDATE`,
            [input.productId,input.idempotencyKey],
          );
          if (replay.rows[0]) {
            const row = replay.rows[0];
            const ownerMatches = input.customerId
              ? row.customer_id === input.customerId && row.guest_token_hash === null
              : row.customer_id === null && row.guest_token_hash === input.guestTokenHash;
            if (!ownerMatches || row.order_reference !== input.orderReference ||
                Number(row.quantity)!==input.quantity ||
                (input.locationId !== undefined && row.location_id !== input.locationId)) {
              throw Object.assign(new Error("stock_idempotency_conflict"), { statusCode:409 });
            }
            if (row.status === "released") {
              // A prior multi-item checkout attempt may have released this hold
              // while rolling back another item. Keep the same idempotency key
              // reusable for a fresh hold after stock is checked below.
              releasedReplay = row;
            } else if (row.status !== "reserved") {
              throw Object.assign(new Error("stock_reservation_expired"), { statusCode:409 });
            } else if (new Date(row.expires_at).getTime() <= Date.now()) {
              // Let the expiry sweep below update the row and restore stock;
              // throwing here would roll those changes back with the transaction.
              expiredReplay = true;
            } else {
              return { status:"reserved",reservationReference:row.id,productName:row.product_name,
                unitPrice:row.unit_price,locationId:row.location_id,locationSnapshot:row.location_snapshot,expiresAt:new Date(row.expires_at).toISOString() };
            }
          }

          const expired = await tx.query<{ quantity:number; location_id:string|null }>(
            `UPDATE public.catalogue_checkout_stock_reservations SET status='expired',updated_at=now()
             WHERE product_id=$1::uuid AND status='reserved' AND expires_at<=now()
             RETURNING quantity,location_id`,[input.productId]);
          await restoreReservedStock(tx,input.productId,expired.rows);
          if (expiredReplay) return { status:"expired" };
          let unitPrice = product.price;
          let availableStock = Number(product.stock_quantity);
          let locationId: string|null = null;
          let locationSnapshot: Record<string,string>|null = null;
          if (input.locationId) {
            const foundLocation = await tx.query<{id:string;unit_price:string;stock_quantity:number;state:string;city:string;stock_location:string;dispatch_point:string}>(
              `SELECT id,unit_price::text AS unit_price,stock_quantity,state,city,stock_location,dispatch_point
               FROM public.catalogue_product_locations
               WHERE id=$1::uuid AND product_id=$2::uuid AND is_active=true FOR UPDATE`,[input.locationId,input.productId]);
            const location = foundLocation.rows[0];
            if (!location) throw Object.assign(new Error('product_location_unavailable'),{statusCode:404});
            unitPrice=location.unit_price; availableStock=Number(location.stock_quantity); locationId=location.id;
            locationSnapshot={id:location.id,state:location.state,city:location.city,stockLocation:location.stock_location,dispatchPoint:location.dispatch_point};
          } else {
            // ARFTECH operations selects dispatch for every checkout: Zuba, Gwagwalada, FCT.
            // Resolve it privately for guest and authenticated orders; customers never choose a location.
            const foundLocation = await tx.query<{id:string;unit_price:string;stock_quantity:number;state:string;city:string;stock_location:string;dispatch_point:string}>(
              `SELECT id,unit_price::text AS unit_price,stock_quantity,state,city,stock_location,dispatch_point
               FROM public.catalogue_product_locations
               WHERE product_id=$1::uuid AND is_active=true
                 AND lower(state) IN ('fct','federal capital territory')
                 AND (lower(city) IN ('zuba','gwagwalada')
                   OR lower(stock_location) LIKE '%zuba%' OR lower(stock_location) LIKE '%gwagwalada%'
                   OR lower(dispatch_point) LIKE '%zuba%' OR lower(dispatch_point) LIKE '%gwagwalada%')
               ORDER BY CASE WHEN lower(city)='zuba' THEN 0 ELSE 1 END,id
               LIMIT 1 FOR UPDATE`,[input.productId]);
            const location = foundLocation.rows[0];
            if (!location) throw Object.assign(new Error('arftech_dispatch_location_unavailable'),{statusCode:409});
            unitPrice=location.unit_price; availableStock=Number(location.stock_quantity); locationId=location.id;
            locationSnapshot={id:location.id,state:location.state,city:location.city,stockLocation:location.stock_location,dispatchPoint:location.dispatch_point};
          }
          // The actual dispatch location is authoritative for both price and stock.
          // Never reserve a product whose location has no valid selling price or stock.
          if (!Number.isFinite(Number(unitPrice)) || Number(unitPrice) <= 0 ||
              !Number.isSafeInteger(availableStock) || availableStock < 1) {
            throw Object.assign(new Error("product_location_unavailable"), { statusCode: 409 });
          }
          if (availableStock < input.quantity) throw Object.assign(new Error("insufficient_stock"), { statusCode:409 });
          const expiry = new Date(Date.now()+15*60_000);
          if (releasedReplay) {
            if (releasedReplay.location_id !== locationId) {
              throw Object.assign(new Error("stock_idempotency_conflict"), { statusCode:409 });
            }
            if (locationId) await tx.query(`UPDATE public.catalogue_product_locations SET stock_quantity=stock_quantity-$2,updated_at=now() WHERE id=$1::uuid AND product_id=$3::uuid`,[locationId,input.quantity,input.productId]);
            else await tx.query(`UPDATE public.catalogue_products SET stock_quantity=stock_quantity-$2,availability=CASE WHEN stock_quantity-$2>0 THEN 'in_stock' ELSE 'out_of_stock' END,updated_at=now() WHERE id=$1::uuid`,[input.productId,input.quantity]);
            await tx.query(
              `UPDATE public.catalogue_checkout_stock_reservations
               SET status='reserved',expires_at=$2,updated_at=now()
               WHERE id=$1::uuid AND status='released'`,
              [releasedReplay.id,expiry],
            );
            return { status:"reserved",reservationReference:releasedReplay.id,productName:product.name,
              unitPrice:releasedReplay.unit_price,locationId:releasedReplay.location_id,
              locationSnapshot:releasedReplay.location_snapshot,expiresAt:expiry.toISOString() };
          }
          const reservationId = randomUUID();
          if (locationId) await tx.query(`UPDATE public.catalogue_product_locations SET stock_quantity=stock_quantity-$2,updated_at=now() WHERE id=$1::uuid AND product_id=$3::uuid`,[locationId,input.quantity,input.productId]);
          else await tx.query(`UPDATE public.catalogue_products SET stock_quantity=stock_quantity-$2,availability=CASE WHEN stock_quantity-$2>0 THEN 'in_stock' ELSE 'out_of_stock' END,updated_at=now() WHERE id=$1::uuid`,[input.productId,input.quantity]);
          await tx.query(
            `INSERT INTO public.catalogue_checkout_stock_reservations
             (id,product_id,order_reference,idempotency_key,customer_id,guest_token_hash,
              quantity,unit_price,product_name,status,expires_at,location_id,location_snapshot)
             VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8::numeric,$9,'reserved',$10,$11::uuid,$12::jsonb)`,
            [reservationId,input.productId,input.orderReference,input.idempotencyKey,
              input.customerId||null,input.guestTokenHash||null,input.quantity,unitPrice,product.name,expiry,locationId,JSON.stringify(locationSnapshot||{})],
          );
          return { status:"reserved",reservationReference:reservationId,productName:product.name,
            unitPrice,locationId,locationSnapshot,expiresAt:expiry.toISOString() };
        });
        if (result.status === "expired") {
          replyError(res,409,"stock_reservation_expired");
          return;
        }
        res.status(200).json(result);
      } catch (error) {
        const status = Number((error as {statusCode?:number})?.statusCode) || 503;
        const message = error instanceof Error ? error.message : "stock_reservation_failed";
        replyError(res,status>=400&&status<500?status:503,
          ["product_unavailable","product_location_unavailable","arftech_dispatch_location_unavailable","stock_idempotency_conflict","stock_reservation_expired","insufficient_stock"].includes(message)
            ? message : "stock_reservation_failed");
      }
      return;
    }

    const parsed = ReferenceSchema.safeParse(req.body);
    if (!parsed.success) { replyError(res,400,"invalid_stock_reservation_request"); return; }
    try {
      const result = await db.transaction(async tx => {
        const referenceLookup = await tx.query<{product_id:string}>(
          `SELECT product_id FROM public.catalogue_checkout_stock_reservations WHERE id=$1::uuid`,
          [parsed.data.reservationReference],
        );
        if (!referenceLookup.rows[0]) throw Object.assign(new Error("stock_reservation_not_found"),{statusCode:404});
        // Always lock product before reservation, matching reserve/expiry lock order.
        await tx.query(`SELECT id FROM public.catalogue_products WHERE id=$1::uuid FOR UPDATE`,[referenceLookup.rows[0].product_id]);
        const found = await tx.query<{
          id:string; product_id:string; quantity:number; status:string; expires_at:Date|string; location_id:string|null;
        }>(
          `SELECT id,product_id,quantity,status,expires_at,location_id
           FROM public.catalogue_checkout_stock_reservations WHERE id=$1::uuid FOR UPDATE`,
          [parsed.data.reservationReference],
        );
        const row=found.rows[0];
        if (!row) throw Object.assign(new Error("stock_reservation_not_found"),{statusCode:404});
        if (row.status==="committed") {
          if(parsed.data.action==="commit") return {status:"committed"};
          throw Object.assign(new Error("stock_reservation_already_committed"),{statusCode:409});
        }
        if (row.status==="released" || row.status==="expired") return {status:row.status};
        if (new Date(row.expires_at).getTime()<=Date.now()) {
          await tx.query(
            `UPDATE public.catalogue_checkout_stock_reservations SET status='expired',updated_at=now()
             WHERE id=$1::uuid AND status='reserved'`,[row.id]);
          await restoreReservedStock(tx,row.product_id,[{quantity:row.quantity,location_id:row.location_id}]);
          return {status:"expired"};
        }
        if(parsed.data.action==="release") {
          await tx.query(
            `UPDATE public.catalogue_checkout_stock_reservations SET status='released',updated_at=now()
             WHERE id=$1::uuid AND status='reserved'`,[row.id]);
          await restoreReservedStock(tx,row.product_id,[{quantity:row.quantity,location_id:row.location_id}]);
          return {status:"released"};
        }
        if(parsed.data.action==="extend") {
          const expiry=new Date(Date.now()+15*60_000);
          await tx.query(
            `UPDATE public.catalogue_checkout_stock_reservations SET expires_at=$2,updated_at=now()
             WHERE id=$1::uuid AND status='reserved'`,[row.id,expiry]);
          return {status:"reserved",expiresAt:expiry.toISOString()};
        }
        await tx.query(
          `UPDATE public.catalogue_checkout_stock_reservations SET status='committed',updated_at=now()
           WHERE id=$1::uuid AND status='reserved'`,[row.id]);
        return {status:"committed"};
      });
      res.status(200).json(result);
    } catch(error) {
      const status=Number((error as {statusCode?:number})?.statusCode)||503;
      const message=error instanceof Error?error.message:"stock_reservation_failed";
      replyError(res,status>=400&&status<500?status:503,
        ["stock_reservation_not_found","stock_reservation_already_committed"].includes(message)?message:"stock_reservation_failed");
    }
  });
  return router;
}
