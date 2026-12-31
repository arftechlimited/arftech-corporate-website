import assert from "node:assert/strict";
import test from "node:test";
import { allocateIdFinderSnapshotSequence } from "./idfinder-tariff-sequence.js";

test("allocates the database-returned monotonic sequence", async () => {
  let calls = 0;
  const tx = { async query(sql: string) {
    calls += 1;
    assert.match(sql, /UPDATE idfinder_tariff_snapshot_sequence/);
    assert.match(sql, /RETURNING last_sequence AS sequence/);
    return { rows: [{ sequence: "42" }] };
  } };
  assert.equal(await allocateIdFinderSnapshotSequence(tx), 42);
  assert.equal(calls, 1);
});

test("fails closed if the sequence row is missing or invalid", async () => {
  await assert.rejects(() => allocateIdFinderSnapshotSequence({
    async query() { return { rows: [] }; },
  }), /sequence_unavailable/);
  await assert.rejects(() => allocateIdFinderSnapshotSequence({
    async query() { return { rows: [{ sequence: "9007199254740992" }] }; },
  }), /sequence_unavailable/);
});

test("never falls back to a process-local sequence", async () => {
  await assert.rejects(() => allocateIdFinderSnapshotSequence({
    async query() { throw new Error("database unavailable"); },
  }), /database unavailable/);
});
