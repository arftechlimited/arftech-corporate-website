import assert from "node:assert/strict";
import test from "node:test";
import { createIdFinderPublisherDatabase } from "./idfinder-publisher-database.js";

test("does not fall back to the shared Command Centre database", () => {
  assert.equal(createIdFinderPublisherDatabase({
    DATABASE_URL: "postgres://command_centre:secret@db.example/arftech",
  }), undefined);
});

test("rejects a publisher URL that uses the shared database role", () => {
  assert.throws(() => createIdFinderPublisherDatabase({
    DATABASE_URL: "postgres://command_centre:secret@db.example/arftech",
    IDFINDER_DATABASE_URL: "postgres://command_centre:other@db.example/arftech",
  }), /dedicated/);
});

test("creates an isolated low-pool publisher database for a distinct role", async () => {
  const database = createIdFinderPublisherDatabase({
    DATABASE_URL: "postgres://command_centre:secret@db.example/arftech",
    IDFINDER_DATABASE_URL: "postgres://idfinder_publisher:secret@db.example/arftech",
    IDFINDER_PGPOOL_MAX: "1",
  });
  assert.ok(database);
  await database.close();
});
