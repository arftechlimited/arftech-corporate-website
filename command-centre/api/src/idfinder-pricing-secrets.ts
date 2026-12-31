import { createHmac } from "node:crypto";

export interface IdFinderPricingSecrets {
  syncSecret: string;
  signingSecret: string;
}

/**
 * Purpose-separate ID Finder feed credentials from the existing pricing sync
 * root. The Platform Worker uses these exact labels; keep both sides aligned.
 */
export function deriveIdFinderPricingSecrets(root: unknown): IdFinderPricingSecrets | null {
  if (typeof root !== "string" || root.length < 32) return null;
  const derive = (purpose: string) =>
    createHmac("sha256", root).update(`arftech:idfinder:${purpose}:v1`).digest("hex");
  return {
    syncSecret: derive("pricing-feed-auth"),
    signingSecret: derive("tariff-signing"),
  };
}
