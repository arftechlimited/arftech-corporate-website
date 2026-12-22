import test from "node:test";
import assert from "node:assert/strict";
import { exportPKCS8, exportSPKI, generateKeyPair, jwtVerify } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";
import {
  createPartnerStaffAssertion,
  PARTNER_STAFF_ASSERTION_AUDIENCE,
  PARTNER_STAFF_ASSERTION_ISSUER,
  PARTNER_STAFF_ASSERTION_PURPOSE,
} from "./partner-network-staff-assertion.js";

const principal: AuthenticatedPrincipal = {
  subject: "staff-subject-1",
  organisationId: "arftech-org-1",
  roles: ["super_admin"],
  divisionIds: [],
  projectIds: [],
};

test("Partner Network staff assertion is signed, audience-bound and short-lived", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await exportSPKI(publicKey);
  const token = await createPartnerStaffAssertion(principal, privateKeyPem);
  assert.equal(typeof token, "string");
  const { payload, protectedHeader } = await jwtVerify(token!, await import("jose").then(({ importSPKI }) => importSPKI(publicKeyPem, "RS256")), {
    issuer: PARTNER_STAFF_ASSERTION_ISSUER,
    audience: PARTNER_STAFF_ASSERTION_AUDIENCE,
    algorithms: ["RS256"],
  });
  assert.equal(protectedHeader.typ, "JWT");
  assert.equal(payload.sub, principal.subject);
  assert.equal(payload.organisation_id, principal.organisationId);
  assert.deepEqual(payload.roles, ["super_admin"]);
  assert.equal(payload.purpose, PARTNER_STAFF_ASSERTION_PURPOSE);
  assert.equal((payload.exp as number) - (payload.iat as number), 45);
  assert.match(payload.jti as string, /^[0-9a-f-]{36}$/i);
});

test("Partner Network staff assertion emits only the approved Super Admin role", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await exportSPKI(publicKey);
  const token = await createPartnerStaffAssertion({
    ...principal,
    roles: ["super_admin", "finance", "executive"],
  }, privateKeyPem);
  assert.ok(token);
  const { payload } = await jwtVerify(token, await import("jose").then(({ importSPKI }) => importSPKI(publicKeyPem, "RS256")), {
    issuer: PARTNER_STAFF_ASSERTION_ISSUER,
    audience: PARTNER_STAFF_ASSERTION_AUDIENCE,
    algorithms: ["RS256"],
  });
  assert.deepEqual(payload.roles, ["super_admin"]);
});

test("Partner Network staff assertion refuses non-Super Admin and incomplete principals", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  assert.equal(await createPartnerStaffAssertion({ ...principal, roles: ["finance"] }, privateKeyPem), null);
  assert.equal(await createPartnerStaffAssertion({ ...principal, organisationId: undefined }, privateKeyPem), null);
  assert.equal(await createPartnerStaffAssertion(principal, undefined), null);
});
