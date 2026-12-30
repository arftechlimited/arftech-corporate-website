import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogueWorker } from "./worker.js";

function request(path, options = {}) {
  return new Request(`https://catalogue-worker.example${path}`, options);
}

test("health check does not open a database connection", async () => {
  let constructed = false;
  class NeverClient {
    constructor() { constructed = true; }
  }
  const worker = createCatalogueWorker({ ClientClass: NeverClient });
  const response = await worker.fetch(request("/healthz"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "arftech-public-catalogue"
  });
  assert.equal(constructed, false);
});

test("CORS preflight advertises enquiry POST without opening a database connection", async () => {
  let constructed = false;
  class NeverClient {
    constructor() { constructed = true; }
  }
  const worker = createCatalogueWorker({ ClientClass: NeverClient });
  const response = await worker.fetch(request("/public/catalogue/enquiries", {
    method: "OPTIONS",
    headers: { Origin: "https://arftech.com.ng" }
  }), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://arftech.com.ng");
  assert.match(response.headers.get("Access-Control-Allow-Methods") || "", /POST/);
  assert.equal(constructed, false);
});

test("rejects unapproved browser origins", async () => {
  const worker = createCatalogueWorker();
  const response = await worker.fetch(request("/public/catalogue/enquiries", {
    method: "POST",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
    body: JSON.stringify({ contactName: "Attacker" })
  }), { ENQUIRY_API: { fetch: async () => { throw new Error("must not forward"); } } });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("forwards only public enquiry POSTs to the Command Centre API", async () => {
  let forwardedRequest;
  const worker = createCatalogueWorker();
  const response = await worker.fetch(request("/public/catalogue/enquiries", {
    method: "POST",
    headers: {
      Origin: "https://www.arftech.com.ng",
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      contactName: "Amina Customer",
      contactEmail: "amina@example.com",
      productName: "Network switch"
    })
  }), {
    ENQUIRY_API: {
      fetch: async incoming => {
        forwardedRequest = incoming;
        return Response.json({ accepted: true, referenceCode: "WEB-ABC1234567" }, { status: 201 });
      }
    }
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { accepted: true, referenceCode: "WEB-ABC1234567" });
  assert.equal(new URL(forwardedRequest.url).pathname, "/public/catalogue/enquiries");
  assert.equal(forwardedRequest.method, "POST");
  assert.equal((await forwardedRequest.json()).contactName, "Amina Customer");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://www.arftech.com.ng");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("enquiry endpoint fails closed when the internal API binding is missing", async () => {
  const worker = createCatalogueWorker();
  const response = await worker.fetch(request("/public/catalogue/enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contactName: "Amina Customer" })
  }), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "enquiry_service_temporarily_unavailable" });
});

test("unknown routes and unsupported methods fail without database access", async () => {
  let constructed = false;
  class NeverClient {
    constructor() { constructed = true; }
  }
  const worker = createCatalogueWorker({ ClientClass: NeverClient });
  const missing = await worker.fetch(request("/private"), {});
  const wrongMethod = await worker.fetch(request("/public/catalogue/products", { method: "POST" }), {});
  assert.equal(missing.status, 404);
  assert.equal(wrongMethod.status, 405);
  assert.equal(constructed, false);
});

test("returns only the public catalogue projection and closes the client", async () => {
  let sqlSeen = "";
  let valuesSeen;
  let closed = false;
  const statements = [];
  class FakeClient {
    constructor(config) {
      assert.equal(config.connectionString, "postgres://hyperdrive");
    }
    async connect() {}
    async query(sql, values) {
      statements.push(sql);
      if (sql === "BEGIN READ ONLY" || sql === "COMMIT" || sql === "ROLLBACK") {
        return { rows: [] };
      }
      sqlSeen = sql;
      valuesSeen = values;
      return { rows: [{
        id: "product-1",
        category: "Agriculture",
        name: "4Tree Booster",
        description: "A verified agriculture product description.",
        specifications: { brand: "4Tree", keyFeatures: ["Improves nutrient uptake"], originState: "Kano", countryManufactured: "Nigeria", ageSuitability: "General use", netWeightValue: 25, netWeightUnit: "kg", supplierBusinessName: "Private Supplier Ltd", supplierMinimumOrder: 50, sellerType: "b2b_partner", technicalSpecifications: "Manufacturer confirmation pending", manufacturer: "Private Supplier Ltd", internalNotes: "Do not publish", customerMinimumOrder: 2 },
        image_urls: ["https://cdn.example/product.jpg"],
        video_url: null,
        brochure_url: null,
        price: "5000.00",
        currency: "NGN",
        stock_quantity: 2,
        customer_minimum_order: 2,
        customer_maximum_order: 8,
        quantity_pricing_enabled: true,
        pricing_tiers: [
          { minimumQuantity: 11, maximumQuantity: 50, unitPrice: "4300.00" },
          { minimumQuantity: 1, maximumQuantity: 10, unitPrice: "4700.00" }
        ],
        dispatch_locations: [
          { state: "FCT", city: "Gwagwalada", stockLocation: "Zuba",
            dispatchPoint: "Internal dispatch instruction", stockQuantity: 2,
            freeShipping: true, freeShippingCountry: "NG",
            freeShippingScope: "states", freeShippingStates: ["FCT"],
            freeShippingLgas: { FCT: ["Gwagwalada"] }, deliveryOffers: [{ feeKobo: 250000 }] }
        ],
        verified: true,
        payment_enabled: false,
        workflow_status: "approved",
        is_published: true,
        created_at: "2026-12-05T08:00:00.000Z",
        updated_at: "2026-12-05T08:00:00.000Z"
      }] };
    }
    async end() { closed = true; }
  }
  const worker = createCatalogueWorker({ ClientClass: FakeClient });
  const response = await worker.fetch(request("/public/catalogue/products", {
    headers: { Origin: "https://www.arftech.com.ng" }
  }), { HYPERDRIVE: { connectionString: "postgres://hyperdrive" } });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(valuesSeen[0], "arftech-limited");
  assert.equal(statements[0], "BEGIN READ ONLY");
  assert.equal(statements[2], "COMMIT");
  assert.match(sqlSeen, /workflow_status = 'approved'/);
  assert.match(sqlSeen, /is_published = true/);
  assert.match(sqlSeen, /verified = true/);
  assert.doesNotMatch(sqlSeen, /(?:^|;)\s*(?:INSERT\s+INTO|UPDATE\s+\S|DELETE\s+FROM)\b/im);
  assert.equal(body.products[0].name, "4Tree Booster");
  assert.equal(body.products[0].stockQuantity, 2);
  assert.equal(body.products[0].availability, "in_stock");
  assert.equal(body.products[0].customerMinimumOrder, 2);
  assert.equal(body.products[0].customerMaximumOrder, 8);
  assert.equal(body.products[0].quantityPricingEnabled, true);
  assert.deepEqual(body.products[0].pricingTiers, [
    { minimumQuantity: 11, maximumQuantity: 50, unitPrice: 4300 },
    { minimumQuantity: 1, maximumQuantity: 10, unitPrice: 4700 }
  ]);
  assert.match(sqlSeen, /catalogue_product_price_tiers/);
  assert.match(sqlSeen, /t\.is_active=true/);
  assert.deepEqual(body.products[0].dispatchLocations, [{
    state: "FCT", city: "Gwagwalada", stockLocation: "Zuba",
    freeShipping: true, freeShippingCountry: "NG",
    freeShippingScope: "states", freeShippingStates: ["FCT"],
    freeShippingLgas: { FCT: ["Gwagwalada"] }
  }]);
  for (const forbidden of ["dispatchPoint", "stockQuantity", "deliveryOffers"]) {
    assert.equal(Object.hasOwn(body.products[0].dispatchLocations[0], forbidden), false, forbidden + " must not be public");
  }
  assert.match(sqlSeen, /catalogue_product_locations/);
  assert.match(sqlSeen, /l\.is_active=true AND l\.stock_quantity>0/);
  assert.match(sqlSeen, /COALESCE\(\(SELECT max\(l\.stock_quantity\)[\s\S]*?\),0\) AS stock_quantity/);
  assert.equal(body.products[0].paymentEnabled, false);
  assert.deepEqual(body.products[0].specifications, {
    brand: "4Tree",
    keyFeatures: ["Improves nutrient uptake"],
    originState: "Kano",
    countryManufactured: "Nigeria",
    ageSuitability: "General use",
    netWeightValue: 25,
    netWeightUnit: "kg",
  });
  for (const forbidden of ["supplierBusinessName", "supplierMinimumOrder", "sellerType", "internalNotes", "customerMinimumOrder", "technicalSpecifications", "manufacturer"]) {
    assert.equal(Object.hasOwn(body.products[0].specifications, forbidden), false, forbidden + " must not be public");
  }
  for (const forbidden of ["verified", "workflowStatus", "isPublished", "createdAt", "updatedAt"]) {
    assert.equal(Object.hasOwn(body.products[0], forbidden), false, forbidden + " must not be public");
  }
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://www.arftech.com.ng");
  assert.equal(closed, true);
});

test("fails closed when Hyperdrive is not configured", async () => {
  const worker = createCatalogueWorker();
  const response = await worker.fetch(request("/public/catalogue/products"), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "catalogue_temporarily_unavailable" });
});

test("database errors return a generic 503 and close the client", async () => {
  let closed = false;
  class FailingClient {
    async connect() { throw new Error("private connection details"); }
    async query() { throw new Error("must not be reached"); }
    async end() { closed = true; }
  }
  const worker = createCatalogueWorker({ ClientClass: FailingClient });
  const response = await worker.fetch(request("/public/catalogue/products"), {
    HYPERDRIVE: { connectionString: "postgres://hyperdrive" }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "public_catalogue_temporarily_unavailable", diagnostic: { stage: "connect", errorName: "Error", errorCode: null } });
  assert.equal(closed, true);
});
