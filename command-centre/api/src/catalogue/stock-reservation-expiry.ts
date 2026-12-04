import type { ApprovalDatabase } from "../approvals/postgres-approval-repository.js";

export interface ExpiredReservationResult {
  expired: number;
  restoredUnits: number;
}

/**
 * Restore stock for expired holds in one transaction.
 *
 * The reservation row is locked before its product row, matching the order
 * used by reserve/release/commit. SKIP LOCKED allows overlapping scheduled
 * invocations without waiting on work already claimed by another invocation.
 * Both the status transition and stock restoration commit atomically.
 */
export async function expireStockReservations(
  db: ApprovalDatabase,
  batchSize = 500,
): Promise<ExpiredReservationResult> {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 5000) {
    throw new Error("invalid_expiry_batch_size");
  }

  return db.transaction(async (tx) => {
    const due = await tx.query<{
      id: string;
      product_id: string;
      organisation_id: string;
      quantity: number;
    }>(
      `SELECT id,product_id,organisation_id,quantity
       FROM catalogue_stock_reservations
       WHERE status='reserved' AND expires_at <= now()
       ORDER BY expires_at,id
       FOR UPDATE SKIP LOCKED
       LIMIT $1::integer`,
      [batchSize],
    );

    let expired = 0;
    let restoredUnits = 0;
    for (const reservation of due.rows) {
      const transitioned = await tx.query<{ id: string }>(
        `UPDATE catalogue_stock_reservations
         SET status='expired',released_at=now(),updated_at=now()
         WHERE id=$1::uuid AND status='reserved' AND expires_at <= now()
         RETURNING id`,
        [reservation.id],
      );
      if (!transitioned.rows[0]) continue;

      const restored = await tx.query<{ stock_quantity: number }>(
        `UPDATE catalogue_products
         SET stock_quantity=stock_quantity+$2::integer,
             availability=CASE WHEN stock_quantity+$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
             updated_at=now()
         WHERE id=$1::uuid AND organisation_id=$3::uuid
         RETURNING stock_quantity`,
        [reservation.product_id, reservation.quantity, reservation.organisation_id],
      );
      if (!restored.rows[0]) {
        // Throwing rolls back the status transition too; never leave an expired
        // reservation whose stock was not restored.
        throw new Error("reservation_product_missing");
      }
      expired += 1;
      restoredUnits += Number(reservation.quantity);
    }
    return { expired, restoredUnits };
  });
}
