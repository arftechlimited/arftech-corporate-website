import test from "node:test";
import assert from "node:assert/strict";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";
import {
  createIdFinderStaffAssertion,
  IDFINDER_STAFF_ASSERTION_AUDIENCE,
  IDFINDER_STAFF_ASSERTION_ISSUER,
  IDFINDER_STAFF_ASSERTION_PURPOSE,
} from "./idfinder-staff-assertion.js";

const principal: AuthenticatedPrincipal = {
  subject: "staff-subject-1",
  organisationId: "arftech-org-1",
  roles: ["staff"],
  divisionIds: [],
  projectIds: [],
};

test("ID Finder assertion is RS256-signed, audience-bound and limited to 45 seconds", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await exportSPKI(publicKey);
  const now = 1_798_000_000_000;
  const token = await createIdFinderStaffAssertion(principal, privateKeyPem, now);
  assert.ok(token);

  const { payload, protectedHeader } = await jwtVerify(
    token,
    await importSPKI(publicKeyPem, "RS256"),
    {
      issuer: IDFINDER_STAFF_ASSERTION_ISSUER,
      audience: IDFINDER_STAFF_ASSERTION_AUDIENCE,
      algorithms: ["RS256"],
      currentDate: new Date(now),
    },
  );

  assert.equal(protectedHeader.alg, "RS256");
  assert.equal(protectedHeader.typ, "JWT");
  assert.equal(payload.sub, principal.subject);
  assert.equal(payload.organisation_id, principal.organisationId);
  assert.equal(payload.purpose, IDFINDER_STAFF_ASSERTION_PURPOSE);
  assert.equal((payload.exp as number) - (payload.iat as number), 45);
  assert.match(payload.jti as string, /^[0-9a-f-]{36}$/i);
  assert.deepEqual(Object.keys(payload).sort(), ["aud", "exp", "iat", "iss", "jti", "organisation_id", "purpose", "sub"].sort());
});

test("ID Finder assertion carries no roles, permissions or customer scope", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const token = await createIdFinderStaffAssertion(
    { ...principal, roles: ["super_admin", "finance"] },
    await exportPKCS8(privateKey),
  );
  assert.ok(token);
  const { payload } = await jwtVerify(token, publicKey, {
    issuer: IDFINDER_STAFF_ASSERTION_ISSUER,
    audience: IDFINDER_STAFF_ASSERTION_AUDIENCE,
    algorithms: ["RS256"],
  });
  assert.equal("roles" in payload, false);
  assert.equal("permissions" in payload, false);
  assert.equal("customer_subject" in payload, false);
});

test("ID Finder assertion rejects client-only or incomplete principals and missing keys", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const pem = await exportPKCS8(privateKey);
  assert.equal(await createIdFinderStaffAssertion({ ...principal, roles: ["client_partner"] }, pem), null);
  assert.equal(await createIdFinderStaffAssertion({ ...principal, organisationId: undefined }, pem), null);
  assert.equal(await createIdFinderStaffAssertion({ ...principal, subject: " staff-subject-1" }, pem), null);
  assert.equal(await createIdFinderStaffAssertion(principal, undefined), null);
  assert.equal(await createIdFinderStaffAssertion(principal, "not-a-private-key"), null);
});
