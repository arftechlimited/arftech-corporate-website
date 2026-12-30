import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { once } from "node:events";
import express from "express";
import type { AddressInfo } from "node:net";
import { createCatalogueRouter, createPublicCatalogueRouter, ProductInputSchema } from "./routes.js";
import type { PublicEnquiryNotifier } from "./public-enquiry-notifier.js";

const product = {
  id: "9b9b9b9b-1111-4111-8111-111111111111",
  category: "ICT infrastructure",
  name: "Enterprise network switch",
  description: "Managed network switch for enterprise connectivity.",
  specifications: { brand: "SwitchCo", originState: "Kano", fullDescription: "Customer description", countryManufactured: "Nigeria", ageSuitability: "General use", netWeightValue: 25, netWeightUnit: "kg", supplierBusinessName: "Private Supplier Ltd", supplierMinimumOrder: 50, sellerType: "b2b_partner", internalNotes: "Do not publish", technicalSpecifications: "Manufacturer confirmation pending", manufacturer: "Private Supplier Ltd" },
  image_urls: ["https://cdn.example.com/switch.jpg"],
  video_url: null,
  brochure_url: "https://cdn.example.com/switch.pdf",
  price: "250000.00",
  currency: "NGN",
  availability: "in_stock",
  stock_quantity: 4,
  verified: true,
  payment_enabled: true,
  workflow_status: "approved",
  is_published: true,
  created_at: "2026-11-30T10:00:00.000Z",
  updated_at: "2026-11-30T11:00:00.000Z",
  customer_minimum_order: 2,
  customer_maximum_order: 8,
  quantity_pricing_enabled: true,
  pricing_tiers: [{ minimumQuantity: 1, maximumQuantity: 5, unitPrice: "240000.00" }],
  dispatch_locations: [{ state: "Kano", city: "Kano Municipal", stockLocation: "Kano", dispatchPoint: "Internal route detail", stockQuantity: 4, freeShipping: true, freeShippingCountry: "NG", freeShippingScope: "states", freeShippingStates: ["Kano"], freeShippingLgas: { Kano: ["Kano Municipal"] }, deliveryOffers: [{ feeKobo: 500000 }] }],
};

async function startServer(database: unknown, notifier?: PublicEnquiryNotifier) {
  const app = express();
  app.use(express.json());
  app.use("/public", createPublicCatalogueRouter(database as never, "arftech-limited", notifier));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}` };
}


test("product input accepts ordinary NGN prices and price-on-request drafts", () => {
  const base = {
    category: "Agriculture",
    name: "4tree Fertilizer",
    description: "Agricultural product details for customer discovery.",
    stockQuantity: 1,
  };
  assert.equal(ProductInputSchema.safeParse({ ...base, price: "25000" }).success, true);
  assert.equal(ProductInputSchema.safeParse({ ...base, price: "25000.00" }).success, true);
  assert.equal(ProductInputSchema.safeParse(base).success, true);
  assert.equal(ProductInputSchema.safeParse({ ...base, price: "25,000" }).success, false);
});

test("product input supports optional Nigerian origin and approved B2B supplier listings", () => {
  const base = {
    category: "Agriculture",
    name: "Bag of rice",
    description: "Quality rice supplied from a verified Nigerian origin.",
    originState: "Kano",
    stockQuantity: 10,
  };
  assert.equal(ProductInputSchema.safeParse(base).success, true);
  assert.equal(ProductInputSchema.safeParse({ ...base, sellerType: "b2b_partner" }).success, false);
  assert.equal(ProductInputSchema.safeParse({ ...base, sellerType: "b2b_partner", supplierBusinessName: "Kano Grains Limited" }).success, true);
  assert.equal(ProductInputSchema.safeParse({ ...base, originState: "Not a real state" }).success, true);
});

test("public catalogue returns only the configured tenant's approved product projection", async () => {
  let queryText = "";
  let queryValues: readonly unknown[] = [];
  const database = {
    query: async (sql: string, values: readonly unknown[]) => {
      queryText = sql;
      queryValues = values;
      return { rows: [product] };
    },
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({ query: async (sql, values = []) => database.query(sql, values) }),
  };
  const { server, url } = await startServer(database);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") || "", /max-age=60/);
    const body = await response.json() as { products: Array<Record<string, unknown>> };
    assert.equal(body.products.length, 1);
    const firstProduct = body.products[0];
    assert.ok(firstProduct);
    assert.equal(firstProduct.name, product.name);
    assert.deepEqual(firstProduct.imageUrls, product.image_urls);
    assert.equal(firstProduct.paymentEnabled, true);
    assert.equal(firstProduct.stockQuantity, 4);
    assert.equal(firstProduct.availability, "in_stock");
    assert.match(queryText, /COALESCE\(\(SELECT max\(l\.stock_quantity\).*?\),0\) AS stock_quantity/s);
    assert.match(queryText, /l\.is_active=true AND l\.stock_quantity>0/);
    assert.deepEqual(firstProduct.specifications, { brand: "SwitchCo", originState: "Kano", fullDescription: "Customer description", countryManufactured: "Nigeria", ageSuitability: "General use", netWeightValue: 25, netWeightUnit: "kg" });
    assert.deepEqual(firstProduct.dispatchLocations, [{ state: "Kano", city: "Kano Municipal", stockLocation: "Kano", freeShipping: true, freeShippingCountry: "NG", freeShippingScope: "states", freeShippingStates: ["Kano"], freeShippingLgas: { Kano: ["Kano Municipal"] } }]);
    for (const forbidden of ["sellerType", "supplierBusinessName", "minimumSellingPrice", "verified", "workflowStatus", "isPublished", "createdAt", "updatedAt"]) assert.equal(Object.hasOwn(firstProduct, forbidden), false, forbidden + " must not be public");
    for (const forbidden of ["supplierBusinessName", "supplierMinimumOrder", "sellerType", "internalNotes", "technicalSpecifications", "manufacturer"]) assert.equal(Object.hasOwn(firstProduct.specifications as object, forbidden), false, forbidden + " must not be public");
    for (const forbidden of ["dispatchPoint", "stockQuantity", "deliveryOffers"]) assert.equal(Object.hasOwn((firstProduct.dispatchLocations as Array<Record<string, unknown>>)[0]!, forbidden), false, forbidden + " must not be public");
    assert.match(queryText, /workflow_status='approved'/);
    assert.match(queryText, /is_published=true/);
    assert.match(queryText, /verified=true/);
    assert.deepEqual(queryValues, ["arftech-limited"]);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public catalogue fails closed when the database is unavailable", async () => {
  const database = {
    query: async () => { throw new Error("database unavailable"); },
    transaction: async () => { throw new Error("not used"); },
  };
  const { server, url } = await startServer(database);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "public_catalogue_temporarily_unavailable" });
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public catalogue returns service unavailable when not configured", async () => {
  const { server, url } = await startServer(undefined);
  try {
    const response = await fetch(url + "/public/catalogue/products");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "catalogue_not_configured" });
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public enquiry is persisted before customer and staff email notifications are attempted", async () => {
  let inserted = false;
  let notified: unknown;
  const database = {
    query: async (sql: string) => {
      if (sql.includes("SELECT id FROM organisations")) {
        return { rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
      }
      if (sql.includes("INSERT INTO enquiries")) {
        inserted = true;
        return { rows: [] };
      }
      throw new Error("unexpected query");
    },
    transaction: async () => { throw new Error("not used"); },
  };
  const notifier: PublicEnquiryNotifier = {
    notify: async enquiry => {
      assert.equal(inserted, true);
      notified = enquiry;
      return { customerAcknowledgementSent: true, staffNotificationSent: true };
    },
  };
  const { server, url } = await startServer(database, notifier);
  try {
    const response = await fetch(url + "/public/catalogue/enquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactName: "Amina Customer",
        contactEmail: "amina@example.com",
        productName: "Network switch",
        message: "Please send pricing.",
      }),
    });
    assert.equal(response.status, 201);
    const body = await response.json() as {
      accepted: boolean; referenceCode: string;
      emailDelivery: { customerAcknowledgementSent: boolean; staffNotificationSent: boolean };
    };
    assert.equal(body.accepted, true);
    assert.match(body.referenceCode, /^WEB-[A-F0-9]{10}$/);
    assert.deepEqual(body.emailDelivery, { customerAcknowledgementSent: true, staffNotificationSent: true });
    assert.equal((notified as { contactName: string }).contactName, "Amina Customer");
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public partnership enquiry accepts an omitted email and still notifies ARFTECH staff", async () => {
  const notified: Array<{ contactEmail: string; contactPhone: string; message: string }> = [];
  const database = {
    query: async (sql: string) => {
      if (sql.includes("SELECT id FROM organisations")) return { rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
      if (sql.includes("INSERT INTO enquiries")) return { rows: [] };
      throw new Error("unexpected query");
    },
    transaction: async () => { throw new Error("not used"); },
  };
  const notifier: PublicEnquiryNotifier = {
    notify: async enquiry => {
      notified.push({ contactEmail: enquiry.contactEmail, contactPhone: enquiry.contactPhone, message: enquiry.message });
      return { customerAcknowledgementSent: false, staffNotificationSent: true };
    },
  };
  const { server, url } = await startServer(database, notifier);
  try {
    const response = await fetch(url + "/public/catalogue/enquiries", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactName: "Amina Partner",
        contactPhone: "+2347053167121",
        productName: "Partnership application",
        message: "Business: Amina Ventures\\nServices: Software and digital platforms",
        purpose: "discussion",
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(notified[0]?.contactEmail, "");
    assert.equal(notified[0]?.contactPhone, "+2347053167121");
    assert.match(notified[0]?.message || "", /Amina Ventures/);
    const body = await response.json() as { emailDelivery: { customerAcknowledgementSent: boolean; staffNotificationSent: boolean } };
    assert.deepEqual(body.emailDelivery, { customerAcknowledgementSent: false, staffNotificationSent: true });
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("public agriculture product enquiries carry the saved product category to the notifier", async () => {
  const productId = "9b9b9b9b-1111-4111-8111-111111111111";
  let notifiedCategory: string | undefined;
  const database = {
    query: async (sql: string) => {
      if (sql.includes("SELECT id FROM organisations")) {
        return { rows: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] };
      }
      if (sql.includes("SELECT id, category FROM catalogue_products")) {
        return { rows: [{ id: productId, category: "Agriculture" }] };
      }
      if (sql.includes("INSERT INTO enquiries")) return { rows: [] };
      throw new Error("unexpected query");
    },
    transaction: async () => { throw new Error("not used"); },
  };
  const notifier: PublicEnquiryNotifier = {
    notify: async enquiry => {
      notifiedCategory = enquiry.category;
      return { customerAcknowledgementSent: true, staffNotificationSent: true };
    },
  };
  const { server, url } = await startServer(database, notifier);
  try {
    const response = await fetch(url + "/public/catalogue/enquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contactName: "Amina Customer",
        contactEmail: "amina@example.com",
        productId,
        productName: "4Tree Booster",
        message: "Please send application details.",
      }),
    });
    assert.equal(response.status, 201);
    assert.equal(notifiedCategory, "Agriculture");
  } finally {
    server.close();
    await once(server, "close");
  }
});


async function startAuthorizedCatalogueServer(roles: string[]) {
  let transactions = 0;
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async () => { transactions += 1; throw new Error("unexpected_database_write"); },
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as typeof req & { principal?: unknown }).principal = {
      organisationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      subject: "staff-subject",
      roles: roles as never,
      divisionIds: [],
      projectIds: [],
    };
    next();
  });
  app.use(createCatalogueRouter(database as never));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}`, transactions: () => transactions };
}

test("ordinary staff cannot create a dispatch location with free shipping", async () => {
  const app = await startAuthorizedCatalogueServer(["staff"]);
  try {
    const response = await fetch(app.url + "/catalogue/products/fe243086-6608-4e72-8be0-0b8d09e9af28/locations", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "FCT", city: "Zuba", stockLocation: "Zuba warehouse",
        dispatchPoint: "Zuba depot", unitPrice: "1000.00", stockQuantity: 5,
        isActive: true, freeShipping: true, freeShippingScope: "country" }),
    });
    assert.equal(response.status, 403);
    assert.equal(app.transactions(), 0);
  } finally { app.server.close(); await once(app.server, "close"); }
});

test("ordinary staff cannot change an existing free-shipping entitlement", async () => {
  const app = await startAuthorizedCatalogueServer(["staff"]);
  try {
    const response = await fetch(app.url + "/catalogue/products/fe243086-6608-4e72-8be0-0b8d09e9af28/locations/46cef4ea-20ba-4dfd-9f22-d3b0e03fc554", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ freeShipping: false }),
    });
    assert.equal(response.status, 403);
    assert.equal(app.transactions(), 0);
  } finally { app.server.close(); await once(app.server, "close"); }
});

test("free-shipping location updates fail closed when the database transaction fails", async () => {
  const app = await startAuthorizedCatalogueServer(["super_admin"]);
  try {
    const response = await fetch(app.url + "/catalogue/products/fe243086-6608-4e72-8be0-0b8d09e9af28/locations/33333333-3333-4333-8333-333333333333", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ freeShipping: true, freeShippingCountry: "Nigeria", freeShippingScope: "country" }),
    });
    assert.equal(response.status, 503);
    assert.equal(app.transactions(), 1);
  } finally { app.server.close(); await once(app.server, "close"); }
});


async function startEnquiryRetryServer(roles: string[], notifier: PublicEnquiryNotifier) {
  const auditWrites: unknown[][] = [];
  const database = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      if (sql.includes("pg_advisory_xact_lock")) return { rows: [] };
      if (sql.includes("SELECT u.id FROM platform_users")) return { rows: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }] };
      if (sql.includes("SELECT e.reference_code")) return { rows: [{
        reference_code: "WEB-8D3AE68D05", contact_name: "ARFTECH Internal Test",
        contact_email: "info@arftech.com.ng", contact_phone: null,
        subject: "Product enquiry: ARFTECH internal enquiry submission test",
        customer_message: "Approved internal test.", urgency: "normal", purpose: "discussion",
        category: null,
      }] };
      if (sql.includes("SELECT id FROM audit_events")) return { rows: [] };
      if (sql.includes("INSERT INTO audit_events")) { auditWrites.push([...values]); return { rows: [] }; }
      throw new Error("unexpected query: " + sql);
    },
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({ query: async (sql, values = []) => database.query(sql, values) }),
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as typeof req & { principal?: unknown }).principal = {
      organisationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      subject: "admin-subject", roles: roles as never, divisionIds: [], projectIds: [],
    };
    next();
  });
  app.use(createCatalogueRouter(database as never, notifier));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}`, auditWrites };
}

test("enquiry notification retry is super-admin-only and sends only the selected channel", async () => {
  let selection: unknown;
  let notice: unknown;
  const notifier: PublicEnquiryNotifier = {
    notify: async (enquiry, requested) => {
      notice = enquiry;
      selection = requested;
      return { customerAcknowledgementSent: false, staffNotificationSent: true };
    },
  };
  const app = await startEnquiryRetryServer(["super_admin"], notifier);
  try {
    const response = await fetch(app.url + "/catalogue/enquiries/WEB-8D3AE68D05/notifications/retry", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerAcknowledgement: false, staffNotification: true }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(selection, { customerAcknowledgement: false, staffNotification: true });
    assert.equal((notice as { referenceCode: string }).referenceCode, "WEB-8D3AE68D05");
    assert.equal(app.auditWrites.length, 1);
    assert.equal(app.auditWrites[0]?.[4], "success");
  } finally { app.server.close(); await once(app.server, "close"); }
});

test("ordinary staff cannot invoke the enquiry notification retry", async () => {
  let called = false;
  const notifier: PublicEnquiryNotifier = {
    notify: async () => { called = true; return { customerAcknowledgementSent: false, staffNotificationSent: false }; },
  };
  const app = await startEnquiryRetryServer(["staff"], notifier);
  try {
    const response = await fetch(app.url + "/catalogue/enquiries/WEB-8D3AE68D05/notifications/retry", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ staffNotification: true }),
    });
    assert.equal(response.status, 403);
    assert.equal(called, false);
    assert.equal(app.auditWrites.length, 0);
  } finally { app.server.close(); await once(app.server, "close"); }
});


async function startProductNotificationServer(existingStock = 0) {
  const queued: Array<{ sql: string; values: readonly unknown[] }> = [];
  const eventProduct = {
    ...product,
    stock_quantity: 5,
    verified: true,
    payment_enabled: true,
    workflow_status: "approved",
    is_published: true,
    customer_minimum_order: 1,
    customer_maximum_order: null,
    minimum_selling_price: "250000.00",
    quantity_pricing_enabled: false,
    pricing_tiers: [],
    dispatch_locations: [],
  };
  const database = {
    query: async () => ({ rows: [] }),
    transaction: async (work: (tx: { query: (sql: string, values?: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) =>
      work({ query: async (sql, values = []) => {
        if (sql.includes("to_regclass")) return { rows: [{ exists: true }] };
        if (sql.includes("SELECT u.id FROM platform_users")) return { rows: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }] };
        if (sql.includes("SELECT name,stock_quantity,is_published FROM catalogue_products")) {
          return { rows: [{ name: product.name, stock_quantity: existingStock, is_published: true }] };
        }
        if (sql.includes("UPDATE catalogue_products")) return { rows: [eventProduct] };
        if (sql.includes("INSERT INTO customer_product_notification_outbox")) {
          queued.push({ sql, values });
          return { rows: [{ event_id: String(values?.[0]) }] };
        }
        return { rows: [] };
      } }),
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as typeof req & { principal?: unknown }).principal = {
      organisationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      subject: "admin-subject", roles: ["super_admin"], divisionIds: [], projectIds: [],
    };
    next();
  });
  app.use(createCatalogueRouter(database as never));
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  return { server, url: `http://127.0.0.1:${address.port}`, queued };
}

test("publishing an approved product queues one product launch notification in the same transaction", async () => {
  const app = await startProductNotificationServer();
  try {
    const response = await fetch(app.url + `/catalogue/products/${product.id}/publish`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    assert.equal(response.status, 200);
    assert.equal(app.queued.length, 1);
    assert.equal(app.queued[0]?.values[2], "new_product");
    assert.equal(app.queued[0]?.values[3], `New product: ${product.name}`);
  } finally { app.server.close(); await once(app.server, "close"); }
});

test("increasing stock on a published product queues a restock notification", async () => {
  const app = await startProductNotificationServer(0);
  try {
    const response = await fetch(app.url + `/catalogue/products/${product.id}/stock`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ stockQuantity: 5 }),
    });
    assert.equal(response.status, 200);
    assert.equal(app.queued.length, 1);
    assert.equal(app.queued[0]?.values[2], "restock");
    assert.equal(app.queued[0]?.values[3], `Back in stock: ${product.name}`);
  } finally { app.server.close(); await once(app.server, "close"); }
});

test("reducing stock does not send a misleading restock notification", async () => {
  const app = await startProductNotificationServer(8);
  try {
    const response = await fetch(app.url + `/catalogue/products/${product.id}/stock`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ stockQuantity: 5 }),
    });
    assert.equal(response.status, 200);
    assert.equal(app.queued.length, 0);
  } finally { app.server.close(); await once(app.server, "close"); }
});
