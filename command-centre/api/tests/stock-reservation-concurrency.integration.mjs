import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { runMigrations } from "../dist/database/migration-runner.js";
import { PostgresDatabase } from "../dist/database/postgres-database.js";
import { expireStockReservations } from "../dist/catalogue/stock-reservation-expiry.js";

const { Pool } = pg;

async function withCatalogueFixture(work) {
  const adminUrl = new URL(process.env.DATABASE_URL);
  const admin = new Pool({ connectionString: adminUrl.toString() });
  const databaseName = `stock_race_${randomUUID().replaceAll("-", "")}`;
  let pool, db;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    adminUrl.pathname = `/${databaseName}`;
    const connectionString = adminUrl.toString();
    pool = new Pool({ connectionString, max: 8 });
    pool.on("error", error => {
      if (error.code !== "57P01") process.stderr.write(`Unexpected stock test pool error: ${error.message}\\n`);
    });
    await runMigrations(pool, { directory: join(process.cwd(), "migrations") });
    db = new PostgresDatabase({ connectionString, maxConnections: 8 });

    const org = randomUUID(), user = randomUUID(), product = randomUUID();
    await db.query(
      "INSERT INTO organisations (id,legal_name,slug) VALUES ($1::uuid,'Stock race test','stock-race-test')",
      [org],
    );
    await db.query(
      `INSERT INTO platform_users (id,identity_provider,identity_subject,display_name,email)
       VALUES ($1::uuid,'test-idp',$2,'Stock Test User',$3)`,
      [user, `stock-${user}`, `${user}@example.test`],
    );
    await db.query(
      "INSERT INTO organisation_memberships (organisation_id,user_id,membership_status,joined_at) VALUES ($1::uuid,$2::uuid,'active',now())",
      [org, user],
    );
    await db.query(
      `INSERT INTO catalogue_products
       (id,organisation_id,category,name,description,price,currency,availability,verified,payment_enabled,
        workflow_status,is_published,created_by_user_id,updated_by_user_id,approved_by_user_id,approved_at,published_at,stock_quantity)
       VALUES ($1::uuid,$2::uuid,'Agriculture','Concurrency test product','A product used only in isolated database concurrency tests.',
        100.00,'NGN','in_stock',true,true,'approved',true,$3::uuid,$3::uuid,$3::uuid,now(),now(),10)`,
      [product, org, user],
    );

    async function createExpiredHold(quantity = 3) {
      const id = randomUUID();
      await db.transaction(async tx => {
        await tx.query(
          "UPDATE catalogue_products SET stock_quantity=stock_quantity-$2::integer WHERE id=$1::uuid",
          [product, quantity],
        );
        await tx.query(
          `INSERT INTO catalogue_stock_reservations
           (id,organisation_id,product_id,customer_id,order_reference,checkout_idempotency_key,
            quantity,unit_price,currency,status,expires_at,created_at)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7::integer,100.00,'NGN','reserved',now()-interval '1 minute',now()-interval '1 hour')`,
          [id, org, product, randomUUID(), `ORDER-${id.slice(0, 8)}`, `IDEMP-${id.slice(0, 8)}`, quantity],
        );
      });
      return id;
    }

    await work({ db, pool, product, createExpiredHold });
  } finally {
    await db?.close();
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await admin.end();
  }
}

async function releaseUsingProductionLockOrder(db, reservationId) {
  return db.transaction(async tx => {
    const locked = await tx.query(
      "SELECT id,product_id,organisation_id,quantity,status FROM catalogue_stock_reservations WHERE id=$1::uuid FOR UPDATE",
      [reservationId],
    );
    const row = locked.rows[0];
    if (!row || row.status !== "reserved") return row?.status ?? "missing";
    await tx.query(
      `UPDATE catalogue_products
       SET stock_quantity=stock_quantity+$2::integer,
           availability=CASE WHEN stock_quantity+$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
           updated_at=now()
       WHERE id=$1::uuid AND organisation_id=$3::uuid`,
      [row.product_id, row.quantity, row.organisation_id],
    );
    await tx.query(
      "UPDATE catalogue_stock_reservations SET status='released',released_at=now(),updated_at=now() WHERE id=$1::uuid AND status='reserved'",
      [reservationId],
    );
    return "released";
  });
}

test("two concurrent expiry workers restore a reservation exactly once", async () => {
  await withCatalogueFixture(async ({ db, product, createExpiredHold }) => {
    const reservationId = await createExpiredHold(3);
    const results = await Promise.all([
      expireStockReservations(db, 50),
      expireStockReservations(db, 50),
    ]);
    assert.equal(results.reduce((sum, item) => sum + item.expired, 0), 1);
    assert.equal(results.reduce((sum, item) => sum + item.restoredUnits, 0), 3);
    const stock = await db.query("SELECT stock_quantity FROM catalogue_products WHERE id=$1::uuid", [product]);
    const state = await db.query("SELECT status FROM catalogue_stock_reservations WHERE id=$1::uuid", [reservationId]);
    assert.equal(stock.rows[0].stock_quantity, 10);
    assert.equal(state.rows[0].status, "expired");
  });
});

test("expiry racing with release restores the reserved quantity exactly once", async () => {
  await withCatalogueFixture(async ({ db, product, createExpiredHold }) => {
    const reservationId = await createExpiredHold(3);
    const results = await Promise.all([
      expireStockReservations(db, 50),
      releaseUsingProductionLockOrder(db, reservationId),
    ]);
    assert.equal(results[0].expired + (results[1] === "released" ? 1 : 0), 1);
    const stock = await db.query("SELECT stock_quantity FROM catalogue_products WHERE id=$1::uuid", [product]);
    const state = await db.query("SELECT status FROM catalogue_stock_reservations WHERE id=$1::uuid", [reservationId]);
    assert.equal(stock.rows[0].stock_quantity, 10);
    assert.ok(["expired", "released"].includes(state.rows[0].status));
  });
});

async function commitUsingProductionLockOrder(db, reservationId) {
  return db.transaction(async tx => {
    const locked = await tx.query(
      "SELECT id,product_id,organisation_id,quantity,status,expires_at FROM catalogue_stock_reservations WHERE id=$1::uuid FOR UPDATE",
      [reservationId],
    );
    const row = locked.rows[0];
    if (!row) return "missing";
    if (row.status === "committed") return "committed";
    if (row.status !== "reserved") return row.status;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await tx.query(
        `UPDATE catalogue_products
         SET stock_quantity=stock_quantity+$2::integer,
             availability=CASE WHEN stock_quantity+$2::integer > 0 THEN 'in_stock' ELSE 'out_of_stock' END,
             updated_at=now()
         WHERE id=$1::uuid AND organisation_id=$3::uuid`,
        [row.product_id, row.quantity, row.organisation_id],
      );
      await tx.query(
        "UPDATE catalogue_stock_reservations SET status='expired',released_at=now(),updated_at=now() WHERE id=$1::uuid AND status='reserved'",
        [reservationId],
      );
      return "expired";
    }
    await tx.query(
      "UPDATE catalogue_stock_reservations SET status='committed',committed_at=now(),updated_at=now() WHERE id=$1::uuid AND status='reserved'",
      [reservationId],
    );
    return "committed";
  });
}

test("expiry racing with commit of an expired hold restores stock exactly once", async () => {
  await withCatalogueFixture(async ({ db, product, createExpiredHold }) => {
    const reservationId = await createExpiredHold(3);
    const results = await Promise.all([
      expireStockReservations(db, 50),
      commitUsingProductionLockOrder(db, reservationId),
    ]);
    assert.ok(results[0].expired <= 1);
    assert.ok(["expired", "committed"].includes(results[1]));
    const stock = await db.query("SELECT stock_quantity FROM catalogue_products WHERE id=$1::uuid", [product]);
    const state = await db.query("SELECT status FROM catalogue_stock_reservations WHERE id=$1::uuid", [reservationId]);
    assert.equal(stock.rows[0].stock_quantity, 10);
    assert.equal(state.rows[0].status, "expired");
  });
});
