import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { createSignedIdFinderTariffSnapshot, type ApprovedIdFinderTariff } from "./idfinder-tariff-snapshot.js";

interface IdFinderPublisherExecutor {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[] }>;
}
interface IdFinderPublisherDatabase extends IdFinderPublisherExecutor {
  transaction<T>(work: (tx: IdFinderPublisherExecutor) => Promise<T>): Promise<T>;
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

/**
 * Dedicated server-to-server feed. It returns only a signed snapshot of
 * operation rows whose individual provider, cost, markup and publication
 * gates are complete. No generic pricing-feed fallback is permitted.
 */
export function createInternalIdFinderPricingRouter(
  db: IdFinderPublisherDatabase | undefined,
  syncSecret: string | undefined,
  signingPrivateKeyPem: string | undefined,
) {
  const router = Router();
  router.get("/", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    if (!syncSecret || !matchesSecret(syncSecret, req.header("x-arftech-idfinder-pricing-key"))) {
      return res.status(401).json({ error: "invalid_idfinder_pricing_credentials" });
    }
    if (!db || !signingPrivateKeyPem) {
      return res.status(503).json({ error: "idfinder_pricing_publisher_not_configured" });
    }
    try {
      const compactJws = await db.transaction(async tx => {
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
             AND markup_approved_at IS NOT NULL
             AND customer_price_kobo = CEIL(supplier_cost_kobo * 1.2)::bigint
             AND provider_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
             AND supplier_cost_evidence_sha256 ~ '^[a-fA-F0-9]{64}$'
             AND markup_approval_sha256 ~ '^[a-fA-F0-9]{64}$'
           ORDER BY operation_code
           FOR SHARE`,
        );
        if (selected.rows.length === 0) throw new Error("idfinder_approved_tariffs_unavailable");
        const tariffs: ApprovedIdFinderTariff[] = selected.rows.map(row => ({
          operationCode: row.operation_code,
          displayName: row.display_name,
          providerCode: row.provider_code,
          providerMappingVersion: row.provider_mapping_version,
          supplierCostKobo: Number(row.supplier_cost_kobo),
          customerPriceKobo: Number(row.customer_price_kobo),
          priceVersion: Number(row.price_version),
          approvedAt: row.markup_approved_at instanceof Date
            ? row.markup_approved_at.toISOString() : new Date(row.markup_approved_at).toISOString(),
          approvalEvidenceHash: row.markup_approval_sha256,
          supplierCostEvidenceHash: row.supplier_cost_evidence_sha256,
          providerReadinessEvidenceHash: row.provider_evidence_sha256,
        }));
        const sequenceResult = await tx.query<{ sequence: number | string }>(
          `UPDATE idfinder_tariff_snapshot_sequence
           SET last_sequence = last_sequence + 1, updated_at = now()
           WHERE singleton = true
           RETURNING last_sequence AS sequence`,
        );
        const rawSequence = sequenceResult.rows[0]?.sequence;
        const sequence = typeof rawSequence === "number" ? rawSequence : Number(rawSequence);
        if (!Number.isSafeInteger(sequence) || sequence < 1) {
          throw new Error("idfinder_snapshot_sequence_unavailable");
        }
        return createSignedIdFinderTariffSnapshot(tariffs, {
          privateKeyPem: signingPrivateKeyPem,
          sequence,
        }).compactJws;
      });
      return res.status(200).json({ snapshot: compactJws, contentType: "application/jose" });
    } catch {
      return res.status(503).json({ error: "idfinder_pricing_snapshot_unavailable" });
    }
  });
  return router;
}
