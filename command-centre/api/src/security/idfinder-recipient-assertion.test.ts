import test from "node:test";
import assert from "node:assert/strict";
import { exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import type { SessionSqlClient } from "./postgres-session-store.js";
import {
  createIdFinderRecipientEligibilityAssertion,
  IDFINDER_RECIPIENT_ASSERTION_AUDIENCE,
  IDFINDER_RECIPIENT_ASSERTION_ISSUER,
  IDFINDER_RECIPIENT_ASSERTION_PURPOSE,
} from "./idfinder-recipient-assertion.js";

const organisationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const recipientSubject = "recipient-subject";
const requesterSubject = "requester-super-admin";
const proposalId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const grantPayloadSha256 = "a".repeat(64);
const now = Date.parse("2026-12-28T12:00:00.000Z");

async function signingKeys() {
  const pair = await generateKeyPair("RS256", { extractable: true });
  return {
    privateKeyPem: await exportPKCS8(pair.privateKey),
    publicKeyPem: await exportSPKI(pair.publicKey),
  };
}

function directory(rows: Array<{ subject: string; organisation_id: string }>) {
  const calls: Array<{ sql: string; values: readonly unknown[] | undefined }> = [];
  const db: SessionSqlClient = {
    async query<Row>(sql: string, values?: readonly unknown[]) {
      calls.push({ sql, values });
      return { rows: rows as Row[] };
    },
  };
  return { db, calls };
}

test("recipient proof is signed, short-lived and contains no HR profile details", async () => {
  const keys = await signingKeys();
  const { db, calls } = directory([{ subject: recipientSubject, organisation_id: organisationId }]);
  const token = await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId, requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
    privateKeyPem: keys.privateKeyPem, now,
  });
  assert.ok(token);
  const { payload, protectedHeader } = await jwtVerify(token, await importSPKI(keys.publicKeyPem, "RS256"), {
    issuer: IDFINDER_RECIPIENT_ASSERTION_ISSUER,
    audience: IDFINDER_RECIPIENT_ASSERTION_AUDIENCE,
    algorithms: ["RS256"],
    currentDate: new Date(now),
  });
  assert.equal(protectedHeader.typ, "JWT");
  assert.equal(payload.sub, recipientSubject);
  assert.equal(payload.organisation_id, organisationId);
  assert.equal(payload.requested_by_subject, requesterSubject);
  assert.equal(payload.proposal_id, proposalId);
  assert.equal(payload.grant_payload_sha256, grantPayloadSha256);
  assert.equal(payload.purpose, IDFINDER_RECIPIENT_ASSERTION_PURPOSE);
  assert.equal((payload.exp as number) - (payload.iat as number), 30);
  const queryCall = calls[0];
  assert.ok(queryCall);
  assert.deepEqual(Object.keys(payload).sort(), [
    "aud", "exp", "iat", "iss", "jti", "organisation_id", "purpose",
    "requested_by_subject", "proposal_id", "grant_payload_sha256", "sub",
  ].sort());
  assert.match(queryCall.sql, /pu\.is_active = true/);
  assert.match(queryCall.sql, /om\.membership_status = 'active'/);
  assert.match(queryCall.sql, /o\.status = 'active'/);
  assert.match(queryCall.sql, /sp\.employment_status = 'active'/);
  assert.deepEqual(queryCall.values, [recipientSubject, organisationId]);
});

test("recipient proof fails closed when no eligible staff record exists", async () => {
  const keys = await signingKeys();
  for (const rows of [[], [{ subject: recipientSubject, organisation_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }]]) {
    const { db } = directory(rows);
    assert.equal(await createIdFinderRecipientEligibilityAssertion({
      db, recipientSubject, organisationId, requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
      privateKeyPem: keys.privateKeyPem, now,
    }), null);
  }
});

test("recipient proof fails closed on ambiguous matching directory records", async () => {
  const keys = await signingKeys();
  const row = { subject: recipientSubject, organisation_id: organisationId };
  const { db } = directory([row, row]);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId, requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
    privateKeyPem: keys.privateKeyPem, now,
  }), null);
});

test("recipient proof rejects invalid inputs before querying the directory", async () => {
  const keys = await signingKeys();
  const { db, calls } = directory([{ subject: recipientSubject, organisation_id: organisationId }]);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId: "not-a-uuid", requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
    privateKeyPem: keys.privateKeyPem, now,
  }), null);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId, requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
    privateKeyPem: undefined, now,
  }), null);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId, requestedBySubject: requesterSubject,
    proposalId: "not-a-uuid", grantPayloadSha256, privateKeyPem: keys.privateKeyPem, now,
  }), null);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject, organisationId, requestedBySubject: requesterSubject,
    proposalId, grantPayloadSha256: "bad-digest", privateKeyPem: keys.privateKeyPem, now,
  }), null);
  assert.equal(calls.length, 0);
});

test("recipient proof rejects a self-target before directory lookup", async () => {
  const keys = await signingKeys();
  const { db, calls } = directory([{ subject: requesterSubject, organisation_id: organisationId }]);
  assert.equal(await createIdFinderRecipientEligibilityAssertion({
    db, recipientSubject: requesterSubject, organisationId, requestedBySubject: requesterSubject, proposalId, grantPayloadSha256,
    privateKeyPem: keys.privateKeyPem, now,
  }), null);
  assert.equal(calls.length, 0);
});
