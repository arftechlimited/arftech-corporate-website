import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("product share pages expose crawlable product content and structured data", async () => {
  const source = await read("functions/store/share/[id].js");
  assert.ok(source.includes("application/ld+json"));
  assert.ok(source.includes('"@type": "Product"'));
  assert.ok(source.includes('name="robots" content="index,follow'));
  assert.ok(source.includes("<h1>${escapeHtml(name)}</h1>"));
  assert.ok(source.includes('<img class="product-image"'));
  assert.ok(source.includes("View product and order"));
  for (const internalField of ["supplierBusinessName", "supplierMinimumOrder", "sellerType", "internalNotes", "dispatchPoint", "deliveryOffers", "workflowStatus", "verified", "manufacturer"]) {
    assert.ok(!source.includes(internalField), "product share page must not expose " + internalField);
  }
  assert.ok(source.includes("escapeHtml(longDescription)"));
  assert.ok(source.includes("safeJson(productSchema)"));
  assert.ok(!source.includes("window.location.replace"));
});

test("live sitemap includes the digital service landing page and published catalogue products", async () => {
  const source = await read("functions/sitemap.xml.js");
  assert.ok(source.includes("https://arftech.com.ng/digital-services.html"));
  assert.ok(source.includes("public/catalogue/products"));
  assert.ok(source.includes("store/share/"));
  assert.ok(source.includes("application/xml"));
  await assert.rejects(access(new URL("../sitemap.xml", import.meta.url)));
});

test("robots policy allows Applebot and all crawlers and advertises IndexNow and the sitemap", async () => {
  const robots = await read("robots.txt");
  assert.ok(robots.includes("User-agent: Applebot\nAllow: /"));
  assert.ok(robots.includes("User-agent: *"));
  assert.ok(robots.includes("Allow: /"));
  assert.ok(robots.includes("Sitemap: https://arftech.com.ng/sitemap.xml"));
  const indexNowWorkflow = await read(".github/workflows/indexnow.yml");
  assert.ok(indexNowWorkflow.includes("api.indexnow.org/indexnow"));
  assert.ok(indexNowWorkflow.includes("sitemap.xml"));
  assert.ok(indexNowWorkflow.includes("workflow_run"));
  assert.ok(indexNowWorkflow.includes("public/catalogue/products"));
  assert.ok(indexNowWorkflow.includes("User-Agent"));
});

test("ArfDigital Service landing page has searchable service content and canonical metadata", async () => {
  const page = await read("digital-services.html");
  assert.ok(page.includes("<title>ArfDigital Service"));
  assert.ok(page.includes('rel="canonical" href="https://arftech.com.ng/digital-services.html"'));
  assert.ok(page.includes("Online Airtime Services"));
  assert.ok(page.includes("Online Mobile Data Services"));
  assert.ok(page.includes("Open ArfDigital Service"));
});
