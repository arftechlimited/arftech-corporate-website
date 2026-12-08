import { randomUUID } from "node:crypto";

export type PricingTransactionType =
  | "store_order" | "airtime" | "data" | "digital_service" | "identity" | "wallet_funding";

export interface PricingSnapshotTransaction {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

export interface CapturePricingSnapshotInput {
  transactionType: PricingTransactionType;
  transactionId: string;
  itemKey: string;
  priceVersionId: string;
  quantity?: number;
}

/**
 * Captures the approved unit price used by a transaction.
 * Call inside the same database transaction that creates/charges the business
 * transaction. The unique key makes retries idempotent; a retry with different
 * details fails rather than rewriting the original snapshot.
 */
export async function capturePricingSnapshot(
  tx: PricingSnapshotTransaction,
  input: CapturePricingSnapshotInput,
  uuid: () => string = randomUUID,
): Promise<{ snapshotId: string; unitPriceKobo: number; totalPriceKobo: number }> {
  const quantity = input.quantity ?? 1;
  if (!/^[A-Z0-9][A-Z0-9_.:-]{1,119}$/.test(input.itemKey)) throw new Error("invalid_pricing_item_key");
  if (!input.transactionId.trim() || input.transactionId.length > 180) throw new Error("invalid_pricing_transaction_id");
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) throw new Error("invalid_pricing_quantity");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.priceVersionId)) {
    throw new Error("invalid_pricing_version_id");
  }

  const inserted = await tx.query<{
    id: string; unit_price_kobo: string | number; total_price_kobo: string | number;
  }>(
    `INSERT INTO central_pricing_transaction_snapshots
      (id,transaction_type,transaction_id,item_key,price_version_id,quantity,unit_price_kobo,total_price_kobo)
     SELECT $1::uuid,$2,$3,$4,v.id,$5,v.customer_price_kobo,v.customer_price_kobo*$5
     FROM central_pricing_price_versions v
     WHERE v.id=$6::uuid AND v.item_key=$4
     ON CONFLICT (transaction_type,transaction_id,item_key) DO NOTHING
     RETURNING id,unit_price_kobo,total_price_kobo`,
    [uuid(),input.transactionType,input.transactionId,input.itemKey,quantity,input.priceVersionId],
  );
  if (inserted.rows[0]) {
    return {
      snapshotId: inserted.rows[0].id,
      unitPriceKobo: Number(inserted.rows[0].unit_price_kobo),
      totalPriceKobo: Number(inserted.rows[0].total_price_kobo),
    };
  }

  const existing = await tx.query<{
    id: string; price_version_id: string; quantity: number;
    unit_price_kobo: string | number; total_price_kobo: string | number;
  }>(
    `SELECT id,price_version_id,quantity,unit_price_kobo,total_price_kobo
     FROM central_pricing_transaction_snapshots
     WHERE transaction_type=$1 AND transaction_id=$2 AND item_key=$3`,
    [input.transactionType,input.transactionId,input.itemKey],
  );
  const row = existing.rows[0];
  if (!row) throw new Error("approved_pricing_version_not_found");
  if (row.price_version_id !== input.priceVersionId || Number(row.quantity) !== quantity) {
    throw new Error("pricing_snapshot_idempotency_conflict");
  }
  return {
    snapshotId: row.id,
    unitPriceKobo: Number(row.unit_price_kobo),
    totalPriceKobo: Number(row.total_price_kobo),
  };
}
