import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { CompactSign, compactVerify } from "jose";
import { Router } from "express";

interface QueryResult<Row> { rows: Row[] }
interface PublisherTransaction {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<QueryResult<Row>>;
}
interface PublisherDatabase {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<QueryResult<Row>>;
  transaction<T>(work: (tx: PublisherTransaction) => Promise<T>): Promise<T>;
}
interface OperationRow {
  operation_code: string;
  display_name: string;
  provider_code: string;
  provider_mapping_version: string;
  provider_readiness_status: string;
  provider_evidence_sha256: string | null;
  provider_verified_by: string | null;
  provider_verified_at: Date | string | null;
  supplier_cost_kobo: number | string | null;
  supplier_cost_evidence_sha256: string | null;
  supplier_cost_verified_by: string | null;
  supplier_cost_verified_at: Date | string | null;
  markup_percent: number | string;
  markup_approval_status: string;
  markup_proposed_by: string | null;
  markup_approved_by: string | null;
  markup_approval_sha256: string | null;
  markup_approved_at: Date | string | null;
  customer_price_kobo: number | string | null;
  price_version: number | string;
  publication_enabled: boolean;
}
const ISSUER = "arftech-command-centre";
const AUDIENCE = "arftech-platform-idfinder";
const SCHEMA = "arftech-idfinder-tariffs-v1";
const MAX_TTL_SECONDS = 60 * 60;
const KEY_BY_OPERATION: Readonly<Record<string, "nin" | "bvn">> = Object.freeze({
  NIN_VERIFICATION: "nin",
  BVN_VERIFICATION: "bvn",
});
const HASH = /^[a-f0-9]{64}$/i;
const PROVIDER_CODE = /^[A-Za-z0-9_.-]{2,80}$/;
const MAPPING_VERSION = /^[A-Za-z0-9_.-]{1,40}$/;

function matchesSecret(expected: string | undefined, supplied: string | undefined): boolean {
  if (!expected || expected.length < 32 || !supplied) return false;
  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && timingSafeEqual(left, right);
}
function positiveInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
function iso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function validOperation(row: OperationRow): boolean {
  const cost = positiveInteger(row.supplier_cost_kobo);
  const price = positiveInteger(row.customer_price_kobo);
  const version = positiveInteger(row.price_version);
  if (!KEY_BY_OPERATION[row.operation_code] || !row.publication_enabled ||
      row.provider_readiness_status !== "verified" || row.markup_approval_status !== "approved" ||
      !cost || !price || !version || Number(row.markup_percent) !== 20 ||
      BigInt(price) !== ((BigInt(cost) * 120n + 99n) / 100n) ||
      !row.provider_code || !PROVIDER_CODE.test(row.provider_code) ||
      !row.provider_mapping_version || !MAPPING_VERSION.test(row.provider_mapping_version) ||
      !row.display_name?.trim() || row.display_name.length > 120 ||
      !HASH.test(row.provider_evidence_sha256 ?? "") ||
      !HASH.test(row.supplier_cost_evidence_sha256 ?? "") ||
      !HASH.test(row.markup_approval_sha256 ?? "") ||
      !row.provider_verified_by || !iso(row.provider_verified_at) ||
      !row.supplier_cost_verified_by || !iso(row.supplier_cost_verified_at) ||
      !row.markup_proposed_by || !row.markup_approved_by ||
      row.markup_proposed_by === row.markup_approved_by || !iso(row.markup_approved_at)) return false;
  return true;
}

export function createInternalIdFinderTariffPublisherRouter(
  db?: PublisherDatabase,
  feedSecret?: string,
  signingSecret?: string,
  clock: () => number = Date.now,
) {
  const router = Router();
  router.get("/", async (req, res) => {
    if (!matchesSecret(feedSecret, req.header("x-arftech-idfinder-pricing-key"))) {
      return res.status(401).json({ error: "invalid_idfinder_pricing_credentials" });
    }
    if (!db || typeof db.transaction !== "function") {
      return res.status(503).json({ error: "idfinder_tariff_publisher_unavailable" });
    }
    if (!signingSecret || signingSecret.length < 32) {
      return res.status(503).json({ error: "idfinder_tariff_signing_not_configured" });
    }
    try {
      const result = await db.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE arftech_idfinder_tariff_publisher");
        return tx.query<OperationRow>(
          `SELECT operation_code, display_name, provider_code, provider_mapping_version,
                  provider_readiness_status, provider_evidence_sha256, provider_verified_by,
                  provider_verified_at, supplier_cost_kobo, supplier_cost_evidence_sha256,
                  supplier_cost_verified_by, supplier_cost_verified_at, markup_percent,
                  markup_approval_status, markup_proposed_by, markup_approved_by,
                  markup_approval_sha256, markup_approved_at, customer_price_kobo,
                  price_version, publication_enabled
             FROM public.idfinder_tariff_operations
            WHERE publication_enabled = true
            ORDER BY operation_code`,
        );
      });
      const rows = result.rows ?? [];
      if (rows.length !== 2 || rows.some((row) => !validOperation(row)) ||
          new Set(rows.map((row) => row.operation_code)).size !== 2) {
        return res.status(409).json({ error: "idfinder_tariff_operations_not_publishable" });
      }
      const tariffs: Record<string, unknown> = {};
      for (const row of rows) {
        const key = KEY_BY_OPERATION[row.operation_code];
        const cost = positiveInteger(row.supplier_cost_kobo)!;
        tariffs[key] = {
          operationCode: row.operation_code,
          displayName: row.display_name.trim(),
          providerCode: row.provider_code,
          providerMappingVersion: row.provider_mapping_version,
          currency: "NGN",
          supplierCostKobo: cost,
          customerPriceKobo: positiveInteger(row.customer_price_kobo)!,
          markupPercent: 20,
          priceVersion: positiveInteger(row.price_version)!,
          approvedAt: iso(row.markup_approved_at)!,
          approvalEvidenceHash: row.markup_approval_sha256!.toLowerCase(),
          supplierCostEvidenceHash: row.supplier_cost_evidence_sha256!.toLowerCase(),
          providerReadinessEvidenceHash: row.provider_evidence_sha256!.toLowerCase(),
        };
      }
      const nowMs = clock();
      if (!Number.isSafeInteger(nowMs) || nowMs <= 0) {
        return res.status(503).json({ error: "idfinder_tariff_clock_unavailable" });
      }
      const issuedAt = Math.floor(nowMs / 1000);
      const expiresAt = issuedAt + MAX_TTL_SECONDS;
      const snapshotId = randomUUID();

      const compact = await db.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE arftech_idfinder_tariff_publisher");
        const state = await tx.query<{
          last_sequence: number | string;
          current_compact_jws: string | null;
          current_snapshot_expires_at: Date | string | null;
        }>(
          `SELECT last_sequence, current_compact_jws, current_snapshot_expires_at
             FROM public.idfinder_tariff_snapshot_sequence
            WHERE singleton=true FOR UPDATE`,
        );
        if (state.rows.length !== 1) throw new Error("idfinder_tariff_sequence_state_missing");
        const previous = Number(state.rows[0].last_sequence);
        if (!Number.isSafeInteger(previous) || previous < 0 || previous >= Number.MAX_SAFE_INTEGER) {
          throw new Error("idfinder_tariff_sequence_invalid");
        }
        const current = state.rows[0];
        if (current.current_compact_jws && current.current_snapshot_expires_at) {
          try {
            const verifiedCurrent = await compactVerify(
              current.current_compact_jws,
              new TextEncoder().encode(signingSecret),
              { algorithms: ["HS256"] },
            );
            const currentPayload = JSON.parse(new TextDecoder().decode(verifiedCurrent.payload));
            const currentExpiry = new Date(current.current_snapshot_expires_at).getTime();
            if (currentPayload.iss === ISSUER && currentPayload.aud === AUDIENCE &&
                currentPayload.schema === SCHEMA && currentPayload.exp * 1000 > nowMs &&
                currentExpiry > nowMs &&
                JSON.stringify(currentPayload.tariffs) === JSON.stringify(tariffs)) {
              return current.current_compact_jws;
            }
          } catch {
            // A corrupt or unverifiable stored snapshot is replaced below.
          }
        }
        const sequence = previous + 1;
        const payload = {
          iss: ISSUER, aud: AUDIENCE, schema: SCHEMA, snapshotId, sequence,
          iat: issuedAt, exp: expiresAt, tariffs,
        };
        const signed = await new CompactSign(new TextEncoder().encode(JSON.stringify(payload)))
          .setProtectedHeader({ alg: "HS256", typ: "JWT" })
          .sign(new TextEncoder().encode(signingSecret));
        const hash = createHash("sha256").update(signed, "utf8").digest("hex");
        const saved = await tx.query(
          `UPDATE public.idfinder_tariff_snapshot_sequence
              SET last_sequence=$1, current_tariff_hash=$2,
                  current_compact_jws=$3, current_snapshot_expires_at=to_timestamp($4),
                  updated_at=now()
            WHERE singleton=true AND last_sequence=$5
            RETURNING last_sequence`,
          [sequence, hash, signed, expiresAt, previous],
        );
        if (saved.rows.length !== 1) throw new Error("idfinder_tariff_sequence_conflict");
        for (const operationCode of ["NIN_VERIFICATION", "BVN_VERIFICATION"]) {
          await tx.query(
            `INSERT INTO public.idfinder_tariff_operation_audit
               (id, operation_code, event_type, actor_subject, reason)
             VALUES ($1, $2, 'publication_enabled', $3, $4)`,
            [randomUUID(), operationCode, "arftech-command-centre-tariff-publisher",
             `Signed tariff snapshot sequence ${sequence} published`],
          );
        }
        return signed;
      });
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Pragma", "no-cache");
      return res.status(200).json({ snapshot: compact });
    } catch {
      return res.status(503).json({ error: "idfinder_tariff_snapshot_unavailable" });
    }
  });
  return router;
}
