import { createHmac, randomUUID } from "node:crypto";

export const IDFINDER_SNAPSHOT_ISSUER = "arftech-command-centre";
export const IDFINDER_SNAPSHOT_AUDIENCE = "arftech-platform-idfinder";
export const IDFINDER_SNAPSHOT_SCHEMA = "arftech-idfinder-tariffs-v1";
export const IDFINDER_MARKUP_PERCENT = 20;

const OPERATION_CODES = new Set(["NIN_VERIFICATION", "BVN_VERIFICATION"]);

export interface ApprovedIdFinderTariff {
  operationCode: string;
  displayName: string;
  providerCode: string;
  providerMappingVersion: string;
  supplierCostKobo: number;
  customerPriceKobo: number;
  priceVersion: number;
  approvedAt: string;
  approvalEvidenceHash: string;
  supplierCostEvidenceHash: string;
  providerReadinessEvidenceHash: string;
}

export interface IdFinderSnapshotOptions {
  signingSecret: string;
  sequence: number;
  now?: number;
  ttlSeconds?: number;
  snapshotId?: string;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

function isSha256(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

function hasExactTwentyPercentMarkup(supplierCostKobo: number, customerPriceKobo: number): boolean {
  if (!isPositiveSafeInteger(supplierCostKobo) || !isPositiveSafeInteger(customerPriceKobo)) return false;
  const supplier = BigInt(supplierCostKobo);
  const expectedCustomerPrice = (supplier * 120n + 99n) / 100n;
  return expectedCustomerPrice === BigInt(customerPriceKobo);
}

function validateTariff(row: ApprovedIdFinderTariff): void {
  if (!OPERATION_CODES.has(row.operationCode)) throw new Error("idfinder_operation_not_allowlisted");
  if (!row.displayName.trim() || row.displayName.length > 120) throw new Error("invalid_idfinder_display_name");
  if (!/^[A-Za-z0-9_.-]{2,80}$/.test(row.providerCode)) throw new Error("invalid_idfinder_provider_mapping");
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(row.providerMappingVersion)) throw new Error("invalid_idfinder_mapping_version");
  if (!hasExactTwentyPercentMarkup(row.supplierCostKobo, row.customerPriceKobo)) {
    throw new Error("idfinder_customer_price_mismatch");
  }
  if (!isPositiveSafeInteger(row.priceVersion)) throw new Error("invalid_idfinder_price_version");
  if (!Number.isFinite(Date.parse(row.approvedAt))) throw new Error("invalid_idfinder_approval_timestamp");
  if (!isSha256(row.approvalEvidenceHash) || !isSha256(row.supplierCostEvidenceHash)
      || !isSha256(row.providerReadinessEvidenceHash)) {
    throw new Error("idfinder_approval_evidence_hash_required");
  }
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

/**
 * Creates a compact HS256 JWS matching the Platform ID Finder tariff verifier
 * for already-approved, evidence-backed rows. This function deliberately does
 * not query or approve database records.
 */
export function createSignedIdFinderTariffSnapshot(
  tariffs: readonly ApprovedIdFinderTariff[],
  options: IdFinderSnapshotOptions,
): { compactJws: string; payload: Record<string, unknown> } {
  if (typeof options.signingSecret !== "string" || options.signingSecret.length < 32) throw new Error("idfinder_snapshot_signing_key_unavailable");
  if (!isPositiveSafeInteger(options.sequence)) throw new Error("invalid_idfinder_snapshot_sequence");
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const ttl = options.ttlSeconds ?? 3600;
  if (!isPositiveSafeInteger(now) || !isPositiveSafeInteger(ttl) || ttl > 86400) {
    throw new Error("invalid_idfinder_snapshot_lifetime");
  }
  if (!Array.isArray(tariffs) || tariffs.length === 0 || tariffs.length > OPERATION_CODES.size) {
    throw new Error("idfinder_approved_tariffs_unavailable");
  }
  const seen = new Set<string>();
  for (const row of tariffs) {
    validateTariff(row);
    if (seen.has(row.operationCode)) throw new Error("duplicate_idfinder_operation");
    seen.add(row.operationCode);
  }
  const ordered = [...tariffs].sort((a, b) => a.operationCode.localeCompare(b.operationCode));
  const snapshotId = options.snapshotId ?? randomUUID();
  if (!/^[0-9a-f-]{36}$/i.test(snapshotId)) throw new Error("invalid_idfinder_snapshot_id");
  const payload = {
    iss: IDFINDER_SNAPSHOT_ISSUER,
    aud: IDFINDER_SNAPSHOT_AUDIENCE,
    schema: IDFINDER_SNAPSHOT_SCHEMA,
    snapshotId,
    sequence: options.sequence,
    iat: now,
    exp: now + ttl,
    tariffs: Object.fromEntries(ordered.map(row => [row.operationCode === "NIN_VERIFICATION" ? "nin" : "bvn", {
      operationCode: row.operationCode,
      displayName: row.displayName,
      providerCode: row.providerCode,
      providerMappingVersion: row.providerMappingVersion,
      currency: "NGN",
      supplierCostKobo: row.supplierCostKobo,
      customerPriceKobo: row.customerPriceKobo,
      markupPercent: IDFINDER_MARKUP_PERCENT,
      priceVersion: row.priceVersion,
      approvedAt: new Date(row.approvedAt).toISOString(),
      approvalEvidenceHash: row.approvalEvidenceHash.toLowerCase(),
      supplierCostEvidenceHash: row.supplierCostEvidenceHash.toLowerCase(),
      providerReadinessEvidenceHash: row.providerReadinessEvidenceHash.toLowerCase(),
    }])),
  };
  const header = { alg: "HS256", typ: "JWT" };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = createHmac("sha256", options.signingSecret).update(signingInput).digest("base64url");
  return { compactJws: `${signingInput}.${signature}`, payload };
}
