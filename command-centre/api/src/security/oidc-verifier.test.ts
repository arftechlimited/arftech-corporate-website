import test from "node:test";
import assert from "node:assert/strict";
import { principalFromVerifiedClaims, createOidcTokenVerifier } from "./oidc-verifier.js";

test("maps trusted identity and access claims to a principal", () => {
  const principal = principalFromVerifiedClaims({
    sub: "identity-subject-1",
    roles: ["division_lead", "staff"],
    division_ids: ["artificial-intelligence-automation"],
    project_ids: ["project-123"],
    organisation_id: "arftech",
  });
  assert.deepEqual(principal, {
    subject: "identity-subject-1",
    roles: ["division_lead", "staff"],
    divisionIds: ["artificial-intelligence-automation"],
    projectIds: ["project-123"],
    organisationId: "arftech",
  });
});

test("rejects unknown privilege claims", () => {
  assert.throws(() => principalFromVerifiedClaims({
    sub: "user-1",
    roles: ["superuser"],
  }), /invalid_roles_claim/);
});

test("rejects malformed scope claims", () => {
  assert.throws(() => principalFromVerifiedClaims({
    sub: "user-1",
    division_ids: "all-divisions",
  }), /invalid_division_ids_claim/);
});

test("requires HTTPS issuer and JWKS endpoints", () => {
  assert.throws(() => createOidcTokenVerifier({
    issuer: "http://issuer.example",
    audience: "arftech-command-centre",
    jwksUrl: "https://issuer.example/jwks",
  }), /must_use_https/);
});
