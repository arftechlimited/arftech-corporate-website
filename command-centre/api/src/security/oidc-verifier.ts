import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { AuthenticatedPrincipal, PlatformRole, TokenVerifier } from "./principal.js";

const ALLOWED_ROLES = new Set<PlatformRole>([
  "super_admin",
  "executive",
  "division_lead",
  "project_manager",
  "finance",
  "staff",
  "client_partner",
]);

export interface OidcVerifierConfig {
  issuer: string;
  audience: string;
  jwksUrl: string;
}

function stringArrayClaim(value: unknown, claimName: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(
    (entry): entry is string => typeof entry === "string" && entry.length > 0 && entry.length <= 160,
  )) {
    throw new Error(`invalid_${claimName}_claim`);
  }
  return [...new Set(value)];
}

/** Only call this mapper with claims returned by successful signature/issuer/audience verification. */
export function principalFromVerifiedClaims(claims: JWTPayload): AuthenticatedPrincipal {
  if (typeof claims.sub !== "string" || claims.sub.length === 0 || claims.sub.length > 255) {
    throw new Error("invalid_subject_claim");
  }

  const rawRoles = stringArrayClaim(claims.roles, "roles");
  if (rawRoles.some((role) => !ALLOWED_ROLES.has(role as PlatformRole))) {
    throw new Error("invalid_roles_claim");
  }

  const divisionIds = stringArrayClaim(claims.division_ids, "division_ids");
  const projectIds = stringArrayClaim(claims.project_ids, "project_ids");
  const organisationId = claims.organisation_id;

  if (organisationId !== undefined &&
      (typeof organisationId !== "string" || organisationId.length === 0 || organisationId.length > 160)) {
    throw new Error("invalid_organisation_id_claim");
  }

  return {
    subject: claims.sub,
    roles: rawRoles as PlatformRole[],
    divisionIds,
    projectIds,
    ...(typeof organisationId === "string" ? { organisationId } : {}),
  };
}

/**
 * Generic OIDC JWT verifier. Configure issuer, audience and the issuer's HTTPS JWKS URL
 * only after selecting an identity provider. Authorization claims must be minted by
 * trusted server-side identity administration, never accepted from user-editable fields.
 */
export function createOidcTokenVerifier(config: OidcVerifierConfig): TokenVerifier {
  const issuerUrl = new URL(config.issuer);
  const jwksUrl = new URL(config.jwksUrl);
  if (issuerUrl.protocol !== "https:" || jwksUrl.protocol !== "https:") {
    throw new Error("oidc_issuer_and_jwks_must_use_https");
  }
  if (!config.audience.trim()) throw new Error("oidc_audience_required");

  const jwks = createRemoteJWKSet(jwksUrl);

  return {
    async verifyBearerToken(token: string): Promise<AuthenticatedPrincipal> {
      if (!token || token.length > 16_384 || token.trim() !== token) {
        throw new Error("invalid_bearer_token");
      }
      const { payload } = await jwtVerify(token, jwks, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ["RS256", "ES256"],
        requiredClaims: ["sub", "iss", "aud", "exp", "iat"],
        clockTolerance: 5,
      });
      return principalFromVerifiedClaims(payload);
    },
  };
}
