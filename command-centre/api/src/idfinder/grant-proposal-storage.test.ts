import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";

const migrationPath = fileURLToPath(new URL("../../migrations/0021_idfinder_grant_proposals.sql", import.meta.url));
const migration = readFileSync(migrationPath, "utf8");

test("ID Finder grant proposals persist immutable payload and digest", () => {
  assert.match(migration, /CREATE TABLE idfinder_grant_proposals/);
  assert.match(migration, /grant_payload jsonb NOT NULL/);
  assert.match(migration, /proposal_sha256 char\(64\) NOT NULL/);
  assert.match(migration, /FOREIGN KEY \(approval_id, organisation_id\)/);
  assert.match(migration, /NEW\.grant_payload IS DISTINCT FROM OLD\.grant_payload/);
  assert.match(migration, /NEW\.proposal_sha256 IS DISTINCT FROM OLD\.proposal_sha256/);
  assert.match(migration, /RAISE EXCEPTION 'idfinder_grant_proposal_immutable'/);
});

test("proposal status transitions are explicitly constrained", () => {
  assert.match(migration, /idfinder_grant_proposal_status_transition_invalid/);
  assert.match(migration, /OLD\.status = 'pending' AND NEW\.status IN \('approved','rejected','expired','cancelled'\)/);
  assert.match(migration, /OLD\.status = 'approved' AND NEW\.status IN \('consumed','expired','cancelled'\)/);
});
