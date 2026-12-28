import test from "node:test";
import assert from "node:assert/strict";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import type { AuthenticatedPrincipal } from "./principal.js";
import {
  createIdFinderGrantAdminAssertion,
  IDFINDER_GRANT_ADMIN_ASSERTION_AUDIENCE,
  IDFINDER_GRANT_ADMIN_ASSERTION_ISSUER,
  IDFINDER_GRANT_ADMIN_ASSERTION_PURPOSE,
} from "./idfinder-grant-admin-assertion.js";

const principal: AuthenticatedPrincipal = {
  subject: "staff-subject-1",
  organisationId: "arftech-org-1",
  roles: ["super_admin"],
  divisionIds: [],
  projectIds: [],
};
const proposalId = "33333333-3333-4333-8333-333333333333";
const grantPayloadSha256 = "a".repeat(64);

test("ID Finder grant admin assertion binds role, proposal and canonical payload digest", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const publicKeyPem = await exportSPKI(publicKey);

  for (const grantRole of ["requester", "approver"] as const) {
    const token = await createIdFinderGrantAdminAssertion({
      principal, grantRole, proposalId, grantPayloadSha256, privateKeyPem,
      now: Date.parse("2026-12-28T12:00:00.000Z"),
    });
    assert.ok(token);
    const { payload, protectedHeader } = await jwtVerify(token, await importSPKI(publicKeyPem, "RS256"), {
      issuer: IDFINDER_GRANT_ADMIN_ASSERTION_ISSUER,
      audience: IDFINDER_GRANT_ADMIN_ASSERTION_AUDIENCE,
      algorithms: ["RS256"],
      currentDate: new Date("2026-12-28T12:00:10.000Z"),
    });
    assert.equal(protectedHeader.typ, "JWT");
    assert.equal(payload.sub, principal.subject);
    assert.equal(payload.organisation_id, principal.organisationId);
    assert.deepEqual(payload.roles, ["super_admin"]);
    assert.equal(payload.purpose, IDFINDER_GRANT_ADMIN_ASSERTION_PURPOSE);
    assert.equal(payload.proposal_id, proposalId);
    assert.equal(payload.grant_payload_sha256, grantPayloadSha256);
    assert.equal(payload.grant_role, grantRole);
    assert.equal((payload.exp as number) - (payload.iat as number), 45);
  }
});

test("ID Finder grant admin assertion rejects incomplete or unsafe inputs", async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const privateKeyPem = await exportPKCS8(privateKey);
  const base = { principal, grantRole: "requester" as const, proposalId, grantPayloadSha256, privateKeyPem };
  assert.equal(await createIdFinderGrantAdminAssertion({ ...base, principal: { ...principal, roles: ["finance"] } }), null);
  assert.equal(await createIdFinderGrantAdminAssertion({ ...base, proposalId: "not-a-uuid" }), null);
  assert.equal(await createIdFinderGrantAdminAssertion({ ...base, grantPayloadSha256: "A".repeat(64) }), null);
  assert.equal(await createIdFinderGrantAdminAssertion({ ...base, grantRole: "other" as "requester" }), null);
  assert.equal(await createIdFinderGrantAdminAssertion({ ...base, privateKeyPem: undefined }), null);
});
