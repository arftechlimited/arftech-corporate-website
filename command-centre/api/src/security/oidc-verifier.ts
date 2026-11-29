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

function validateHttpsEndpoint(value: string, name: "issuer" | "jwks"): URL {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048 || value.trim() !== value) {
    throw new Error(`oidc_${name}_invalid`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`oidc_${name}_invalid`);
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.hash !== "" ||
    (name === "issuer" && parsed.search !== "")
  ) {
    throw new Error(`oidc_${name}_must_be_trusted_https_url`);
  }
  return parsed;
}

function stringArrayClaim(value: unknown, claimName: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(
    (entry): entry is string =>
      typeof entry === "string" && entry.length > 0 && entry.length <= 160 && entry.trim() === entry,
  )) {
    throw new Error(`invalid_${claimName}_claim`);
  }
  return [...new Set(value)];
}

/** Only call this mapper with claims returned by successful signature/issuer/audience verification. */
export function principalFromVerifiedClaims(claims: JWTPayload): AuthenticatedPrincipal {
  if (
    typeof claims.sub !== "string" ||
    claims.sub.length === 0 ||
    claims.sub.length > 255 ||
    claims.sub.trim() !== claims.sub
  ) {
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
      (typeof organisationId !== "string" || organisationId.length === 0 ||
       organisationId.length > 160 || organisationId.trim() !== organisationId)) {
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
  validateHttpsEndpoint(config.issuer, "issuer");
  const jwksUrl = validateHttpsEndpoint(config.jwksUrl, "jwks");
  if (
    typeof config.audience !== "string" ||
    config.audience.length === 0 ||
    config.audience.length > 512 ||
    config.audience.trim() !== config.audience
  ) {
    throw new Error("oidc_audience_invalid");
  }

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
        maxTokenAge: "15m",
        clockTolerance: 5,
      });
      return principalFromVerifiedClaims(payload);
    },
  };
}
