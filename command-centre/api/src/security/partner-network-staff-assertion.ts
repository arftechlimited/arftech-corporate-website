import { randomUUID } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";

export const PARTNER_STAFF_ASSERTION_ISSUER = "https://command-centre.arftech.com.ng";
export const PARTNER_STAFF_ASSERTION_AUDIENCE = "arftech-platform-api:partner-network";
export const PARTNER_STAFF_ASSERTION_PURPOSE = "partner-network-staff-action";
const ASSERTION_LIFETIME_SECONDS = 45;

/**
 * Mint a one-use, short-lived assertion for the Platform API.
 *
 * The only accepted input is the principal attached by Command Centre's
 * authenticated session middleware after the database-backed principal
 * resolver has checked active staff and organisation membership. Never call
 * this with request-body, query-string, or browser-provided identity fields.
 * Partner Network territory authority is deliberately not included: the
 * Platform API resolves that from its own explicit staff-grant table.
 */
export async function createPartnerStaffAssertion(
  principal: AuthenticatedPrincipal,
  privateKeyPem: string | undefined,
  now = Date.now(),
): Promise<string | null> {
  if (!principal ||
      typeof principal.subject !== "string" || !principal.subject ||
      principal.subject.length > 255 || principal.subject.trim() !== principal.subject ||
      typeof principal.organisationId !== "string" || !principal.organisationId ||
      principal.organisationId.length > 160 || principal.organisationId.trim() !== principal.organisationId ||
      !Array.isArray(principal.roles) || !principal.roles.includes("super_admin") ||
      typeof privateKeyPem !== "string" || !privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    return null;
  }

  try {
    const key = await importPKCS8(privateKeyPem, "RS256");
    const issuedAt = Math.floor(now / 1000);
    return await new SignJWT({
      purpose: PARTNER_STAFF_ASSERTION_PURPOSE,
      organisation_id: principal.organisationId,
      // The Platform API only needs proof of the approved first-release role.
      // Do not propagate unrelated Command Centre roles into this assertion.
      roles: ["super_admin"],
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(PARTNER_STAFF_ASSERTION_ISSUER)
      .setAudience(PARTNER_STAFF_ASSERTION_AUDIENCE)
      .setSubject(principal.subject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_LIFETIME_SECONDS)
      .sign(key);
  } catch {
    return null;
  }
}
