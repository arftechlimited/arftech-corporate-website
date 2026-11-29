import test from "node:test";
import assert from "node:assert/strict";
import { principalFromVerifiedClaims, createOidcTokenVerifier } from "./oidc-verifier.js";

const validConfig = {
  issuer: "https://identity.example/tenant",
  audience: "arftech-command-centre",
  jwksUrl: "https://identity.example/tenant/.well-known/jwks.json",
};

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

test("rejects blank, padded and oversized identity subjects", () => {
  for (const sub of ["", "  user-1", "user-1 ", "x".repeat(256)]) {
    assert.throws(() => principalFromVerifiedClaims({ sub }), /invalid_subject_claim/);
  }
});

test("rejects whitespace-padded scope and organisation claims", () => {
  assert.throws(() => principalFromVerifiedClaims({
    sub: "user-1",
    project_ids: [" project-1"],
  }), /invalid_project_ids_claim/);
  assert.throws(() => principalFromVerifiedClaims({
    sub: "user-1",
    organisation_id: " arftech",
  }), /invalid_organisation_id_claim/);
});

test("accepts a complete HTTPS OIDC configuration", () => {
  assert.doesNotThrow(() => createOidcTokenVerifier(validConfig));
});

test("rejects non-HTTPS issuer and JWKS endpoints", () => {
  assert.throws(() => createOidcTokenVerifier({
    ...validConfig,
    issuer: "http://identity.example/tenant",
  }), /oidc_issuer_must_be_trusted_https_url/);
  assert.throws(() => createOidcTokenVerifier({
    ...validConfig,
    jwksUrl: "http://identity.example/jwks",
  }), /oidc_jwks_must_be_trusted_https_url/);
});

test("rejects issuer URLs with query strings, fragments or embedded credentials", () => {
  for (const issuer of [
    "https://identity.example/tenant?next=other",
    "https://identity.example/tenant#fragment",
    "https://user:password@identity.example/tenant",
  ]) {
    assert.throws(() => createOidcTokenVerifier({ ...validConfig, issuer }), /oidc_issuer_must_be_trusted_https_url/);
  }
});

test("rejects JWKS URLs with fragments or embedded credentials", () => {
  for (const jwksUrl of [
    "https://identity.example/jwks#fragment",
    "https://user:password@identity.example/jwks",
  ]) {
    assert.throws(() => createOidcTokenVerifier({ ...validConfig, jwksUrl }), /oidc_jwks_must_be_trusted_https_url/);
  }
});

test("rejects blank, padded and oversized audiences", () => {
  for (const audience of ["", " arftech", "arftech ", "x".repeat(513)]) {
    assert.throws(() => createOidcTokenVerifier({ ...validConfig, audience }), /oidc_audience_invalid/);
  }
});
