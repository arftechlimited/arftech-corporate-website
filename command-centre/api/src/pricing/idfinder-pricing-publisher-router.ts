import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { createSignedIdFinderTariffSnapshot, type ApprovedIdFinderTariff } from "./idfinder-tariff-snapshot.js";

interface IdFinderPublisherExecutor {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface IdFinderPublisherDatabase extends IdFinderPublisherExecutor {
  transaction<T>(work: (tx: IdFinderPublisherExecutor) => Promise<T>): Promise<T>;
}

function parsePositiveSafeInteger(value: unknown): number {
  if (typeof value === "number") {
    if (Number.isSafeInteger(value) && value > 0) return value;
    throw new Error("idfinder_tariff_integer_invalid");
  }
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) {
    const exact = BigInt(value);
    if (exact <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(exact);
  }
  throw new Error("idfinder_tariff_integer_invalid");
}

function parseNonNegativeSafeInteger(value: unknown): number {
  if (typeof value === "number") {
    if (Number.isSafeInteger(value) && value >= 0) return value;
    throw new Error("idfinder_snapshot_sequence_unavailable");
  }
  if (typeof value === "string" && /^(0|[1-9]\d*)$/.test(value)) {
    const exact = BigInt(value);
    if (exact <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(exact);
  }
  throw new Error("idfinder_snapshot_sequence_unavailable");
}

function matchesSecret(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}

interface PublisherRow {
  operation_code: string;
  display_name: string;
  provider_code: string;
  provider_mapping_version: string;
  supplier_cost_kobo: number | string;
  customer_price_kobo: number | string;
  price_version: number | string;
  markup_approved_at: Date | string;
  markup_approval_sha256: string;
  supplier_cost_evidence_sha256: string;
  provider_evidence_sha256: string;
}
interface SnapshotStateRow {
  last_sequence: number | string;
  current_tariff_hash: string | null;
  current_compact_jws: string | null;
  current_snapshot_expires_at: Date | string | null;
}

/**
 * Dedicated server-to-server feed. Identical approved tariff state reuses the
 * persisted signed snapshot; only a changed/near-expiry snapshot consumes a
 * new database sequence. No generic pricing-feed fallback is permitted.
 */
export function createInternalIdFinderPricingRouter(
  db: IdFinderPublisherDatabase | undefined,
  syncSecret: string | undefined,
  signingSecret: string | undefined,
) {
  const router = Router();
  router.get("/", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    if (!syncSecret || !matchesSecret(syncSecret, req.header("x-arftech-idfinder-pricing-key"))) {
      return res.status(401).json({ error: "invalid_idfinder_pricing_credentials" });
    }
    if (!db || !signingSecret || signingSecret.length < 32) {
      return res.status(503).json({ error: "idfinder_pricing_publisher_not_configured" });
    }
    try {
      const compactJws = await db.transaction(async tx => {
        const stateResult = await tx.query<SnapshotStateRow>(
          `SELECT last_sequence, current_tariff_hash, current_compact_jws, current_snapshot_expires_at
           FROM idfinder_tariff_snapshot_sequence
           WHERE singleton = true
           FOR UPDATE`,
        );
        const selected = await tx.query<PublisherRow>(
          `SELECT operation_code, display_name, provider_code, provider_mapping_version,
                  supplier_cost_kobo, customer_price_kobo, price_version, markup_approved_at,
                  markup_approval_sha256, supplier_cost_evidence_sha256, provider_evidence_sha256
           FROM idfinder_tariff_operations
           WHERE publication_enabled = true
             AND provider_readiness_status = 'verified'
             AND provider_verified_at IS NOT NULL
             AND supplier_cost_kobo IS NOT NULL
             AND supplier_cost_verified_at IS NOT NULL
             AND markup_percent = 20
             AND markup_approval_status = 'approved'
             AND markup_proposed_by IS NOT NULL
             AND markup_approved_by IS NOT NULL
             AND markup_proposed_by <> markup_approved_by
             AND markup_approved_at IS NOT NULL
             AND customer_price_kobo = CEIL(supplier_cost_kobo::numeric * 120 / 100)::bigint
             AND provider_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
             AND supplier_cost_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
             AND markup_approval_sha256 ~ '^[a-fA-F0-9]{64}$'
           ORDER BY operation_code`,
        );
        if (selected.rows.length === 0) throw new Error("idfinder_approved_tariffs_unavailable");
        const tariffs: ApprovedIdFinderTariff[] = selected.rows.map(row => ({
          operationCode: row.operation_code,
          displayName: row.display_name,
          providerCode: row.provider_code,
          providerMappingVersion: row.provider_mapping_version,
          supplierCostKobo: parsePositiveSafeInteger(row.supplier_cost_kobo),
          customerPriceKobo: parsePositiveSafeInteger(row.customer_price_kobo),
          priceVersion: parsePositiveSafeInteger(row.price_version),
          approvedAt: row.markup_approved_at instanceof Date
            ? row.markup_approved_at.toISOString() : new Date(row.markup_approved_at).toISOString(),
          approvalEvidenceHash: row.markup_approval_sha256,
          supplierCostEvidenceHash: row.supplier_cost_evidence_sha256,
          providerReadinessEvidenceHash: row.provider_evidence_sha256,
        }));
        const tariffHash = createHash("sha256").update(JSON.stringify(tariffs)).digest("hex");
        const state = stateResult.rows[0];
        if (!state) throw new Error("idfinder_snapshot_sequence_unavailable");
        const expiry = state.current_snapshot_expires_at
          ? new Date(state.current_snapshot_expires_at).getTime() : 0;
        if (state.current_tariff_hash === tariffHash && state.current_compact_jws
            && Number.isFinite(expiry) && expiry > Date.now() + 10 * 60 * 1000) {
          return state.current_compact_jws;
        }
        const previousSequence = parseNonNegativeSafeInteger(state.last_sequence);
        if (previousSequence >= Number.MAX_SAFE_INTEGER) {
          throw new Error("idfinder_snapshot_sequence_unavailable");
        }
        const sequence = previousSequence + 1;
        const signed = createSignedIdFinderTariffSnapshot(tariffs, {
          signingSecret,
          sequence,
        });
        const exp = signed.payload.exp;
        const snapshotId = signed.payload.snapshotId;
        if (typeof exp !== "number" || typeof snapshotId !== "string") {
          throw new Error("idfinder_snapshot_claims_invalid");
        }
        const saved = await tx.query(
          `UPDATE idfinder_tariff_snapshot_sequence
           SET last_sequence = $1, current_tariff_hash = $2, current_compact_jws = $3,
               current_snapshot_expires_at = to_timestamp($4), updated_at = now()
           WHERE singleton = true
           RETURNING last_sequence`,
          [sequence, tariffHash, signed.compactJws, exp],
        );
        if (saved.rows.length !== 1) throw new Error("idfinder_snapshot_persist_failed");
        return signed.compactJws;
      });
      return res.status(200).json({ snapshot: compactJws, contentType: "application/jose" });
    } catch {
      return res.status(503).json({ error: "idfinder_pricing_snapshot_unavailable" });
    }
  });
  return router;
}
