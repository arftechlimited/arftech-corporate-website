import { randomUUID } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";

export const IDFINDER_GRANT_ADMIN_ASSERTION_ISSUER = "https://command-centre.arftech.com.ng";
export const IDFINDER_GRANT_ADMIN_ASSERTION_AUDIENCE = "arftech-platform-api:idfinder-grant-admin";
export const IDFINDER_GRANT_ADMIN_ASSERTION_PURPOSE = "idfinder-grant-administration";
const ASSERTION_LIFETIME_SECONDS = 45;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Mint a requester- or approver-specific proof for one immutable ID Finder
 * grant proposal. Identity, organisation and role come only from the
 * authenticated Command Centre principal; proposal and digest are supplied
 * by the server-side proposal workflow, never accepted from browser identity
 * fields. The Platform API must verify and consume the JTI atomically.
 */
export async function createIdFinderGrantAdminAssertion(input: {
  principal: AuthenticatedPrincipal;
  grantRole: "requester" | "approver";
  proposalId: string;
  grantPayloadSha256: string;
  privateKeyPem: string | undefined;
  now?: number;
}): Promise<string | null> {
  const { principal, grantRole, proposalId, grantPayloadSha256, privateKeyPem } = input;
  if (!principal ||
      typeof principal.subject !== "string" || !principal.subject ||
      principal.subject.length > 255 || principal.subject.trim() !== principal.subject ||
      typeof principal.organisationId !== "string" || !principal.organisationId ||
      principal.organisationId.length > 160 || principal.organisationId.trim() !== principal.organisationId ||
      !Array.isArray(principal.roles) || !principal.roles.includes("super_admin") ||
      (grantRole !== "requester" && grantRole !== "approver") ||
      typeof proposalId !== "string" || !UUID.test(proposalId) ||
      typeof grantPayloadSha256 !== "string" || !/^[0-9a-f]{64}$/.test(grantPayloadSha256) ||
      typeof privateKeyPem !== "string" || !privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    return null;
  }

  const now = input.now ?? Date.now();
  if (!Number.isSafeInteger(now) || now < 0) return null;
  try {
    const key = await importPKCS8(privateKeyPem, "RS256");
    const issuedAt = Math.floor(now / 1000);
    return await new SignJWT({
      purpose: IDFINDER_GRANT_ADMIN_ASSERTION_PURPOSE,
      organisation_id: principal.organisationId,
      roles: ["super_admin"],
      proposal_id: proposalId,
      grant_payload_sha256: grantPayloadSha256,
      grant_role: grantRole,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(IDFINDER_GRANT_ADMIN_ASSERTION_ISSUER)
      .setAudience(IDFINDER_GRANT_ADMIN_ASSERTION_AUDIENCE)
      .setSubject(principal.subject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_LIFETIME_SECONDS)
      .sign(key);
  } catch {
    return null;
  }
}
