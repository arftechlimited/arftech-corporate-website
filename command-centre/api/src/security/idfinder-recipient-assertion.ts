import { randomUUID } from "node:crypto";
import { importPKCS8, SignJWT } from "jose";
import type { SessionSqlClient } from "./postgres-session-store.js";

export const IDFINDER_RECIPIENT_ASSERTION_ISSUER = "https://command-centre.arftech.com.ng";
export const IDFINDER_RECIPIENT_ASSERTION_AUDIENCE = "arftech-platform-api:idfinder-recipient-eligibility";
export const IDFINDER_RECIPIENT_ASSERTION_PURPOSE = "idfinder-recipient-eligibility";
const ASSERTION_LIFETIME_SECONDS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 &&
    value.length <= max && value.trim() === value;
}

interface EligibleRecipientRow {
  subject: string;
  organisation_id: string;
}

/**
 * Mint a minimal, short-lived proof that the exact recipient is currently an
 * active staff member of the requested organisation. Call only after the
 * caller has been authenticated and authorized by Command Centre.
 *
 * This helper deliberately returns no HR profile fields. A missing, ineligible
 * or ambiguous directory match fails closed. The Platform API must still verify
 * the assertion, bind it to the grant target and consume its JTI atomically.
 */
export async function createIdFinderRecipientEligibilityAssertion(input: {
  db: SessionSqlClient;
  recipientSubject: string;
  organisationId: string;
  requestedBySubject: string;
  proposalId: string;
  grantPayloadSha256: string;
  privateKeyPem: string | undefined;
  now?: number;
}): Promise<string | null> {
  const { db, recipientSubject, requestedBySubject, proposalId, grantPayloadSha256, privateKeyPem } = input;
  const organisationId = typeof input.organisationId === "string" ? input.organisationId.toLowerCase() : input.organisationId;
  if (!db || typeof db.query !== "function" ||
      !validText(recipientSubject, 255) ||
      !validText(organisationId, 36) || !UUID.test(organisationId) ||
      !validText(requestedBySubject, 255) ||
      !validText(proposalId, 36) || !UUID.test(proposalId) ||
      typeof grantPayloadSha256 !== "string" || !/^[0-9a-f]{64}$/.test(grantPayloadSha256) ||
      recipientSubject === requestedBySubject ||
      typeof privateKeyPem !== "string" || !privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    return null;
  }

  const result = await db.query<EligibleRecipientRow>(
    `SELECT pu.identity_subject AS subject, sp.organisation_id::text AS organisation_id
       FROM platform_users pu
       JOIN organisation_memberships om
         ON om.user_id = pu.id
        AND om.organisation_id = $2::uuid
        AND om.membership_status = 'active'
       JOIN organisations o
         ON o.id = om.organisation_id
        AND o.status = 'active'
       JOIN staff_profiles sp
         ON sp.user_id = pu.id
        AND sp.organisation_id = om.organisation_id
        AND sp.employment_status = 'active'
      WHERE pu.identity_subject = $1
        AND pu.is_active = true
      LIMIT 2
      FOR SHARE OF pu, om, o, sp`,
    [recipientSubject, organisationId],
  );

  // LIMIT 2 lets us distinguish one exact eligible directory record from
  // missing or ambiguous records without exposing any profile information.
  if (result.rows.length !== 1 ||
      result.rows[0]?.subject !== recipientSubject ||
      result.rows[0]?.organisation_id !== organisationId) {
    return null;
  }

  const now = input.now ?? Date.now();
  if (!Number.isSafeInteger(now) || now < 0) return null;
  try {
    const key = await importPKCS8(privateKeyPem, "RS256");
    const issuedAt = Math.floor(now / 1000);
    return await new SignJWT({
      purpose: IDFINDER_RECIPIENT_ASSERTION_PURPOSE,
      organisation_id: organisationId,
      requested_by_subject: requestedBySubject,
      proposal_id: proposalId,
      grant_payload_sha256: grantPayloadSha256,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(IDFINDER_RECIPIENT_ASSERTION_ISSUER)
      .setAudience(IDFINDER_RECIPIENT_ASSERTION_AUDIENCE)
      .setSubject(recipientSubject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ASSERTION_LIFETIME_SECONDS)
      .sign(key);
  } catch {
    return null;
  }
}
