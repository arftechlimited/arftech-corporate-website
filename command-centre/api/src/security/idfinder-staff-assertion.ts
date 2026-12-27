import { randomUUID } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";

export const IDFINDER_STAFF_ASSERTION_ISSUER = "https://command-centre.arftech.com.ng";
export const IDFINDER_STAFF_ASSERTION_AUDIENCE = "arftech-platform-api:idfinder";
export const IDFINDER_STAFF_ASSERTION_PURPOSE = "idfinder-staff-action";
const ASSERTION_LIFETIME_SECONDS = 45;
const STAFF_ROLES = new Set([
  "super_admin",
  "executive",
  "division_lead",
  "project_manager",
  "finance",
  "staff",
]);

/**
 * Mint a one-use, short-lived proof of an authenticated Command Centre staff
 * session for the ID Finder metadata authorization boundary.
 *
 * This assertion proves identity and organisation membership only. It does
 * not carry permissions, customer scope, or authority from browser input.
 * The Platform API must independently check its ID Finder grant and consume
 * the JTI. Never reuse the Partner Network signing key or audience.
 */
export async function createIdFinderStaffAssertion(
  principal: AuthenticatedPrincipal,
  privateKeyPem: string | undefined,
  now = Date.now(),
): Promise<string | null> {
  if (
    !principal ||
    typeof principal.subject !== "string" ||
    !principal.subject ||
    principal.subject.length > 160 ||
    principal.subject.trim() !== principal.subject ||
    typeof principal.organisationId !== "string" ||
    !principal.organisationId ||
    principal.organisationId.length > 160 ||
    principal.organisationId.trim() !== principal.organisationId ||
    !Array.isArray(principal.roles) ||
    !principal.roles.some((role) => STAFF_ROLES.has(role)) ||
    typeof privateKeyPem !== "string" ||
    !privateKeyPem.includes("BEGIN PRIVATE KEY") ||
    !Number.isSafeInteger(now) ||
    now <= 0
  ) {
    return null;
  }

  try {
    const key = await importPKCS8(privateKeyPem, "RS256");
    const issuedAt = Math.floor(now / 1000);
    return await new SignJWT({
      purpose: IDFINDER_STAFF_ASSERTION_PURPOSE,
      organisation_id: principal.organisationId,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(IDFINDER_STAFF_ASSERTION_ISSUER)
      .setAudience(IDFINDER_STAFF_ASSERTION_AUDIENCE)
      .setSubject(principal.subject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_LIFETIME_SECONDS)
      .sign(key);
  } catch {
    return null;
  }
}
