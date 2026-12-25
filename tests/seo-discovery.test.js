import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("product share pages expose crawlable product content and structured data", async () => {
  const source = await read("functions/store/share/[id].js");
  assert.match(source, /application\/ld\+json/);
  assert.match(source, /"@type": "Product"/);
  assert.match(source, /name="robots" content="index,follow/);
  assert.match(source, /<h1>\$\{escapeHtml\(name\)\}<\/h1>/);
  assert.match(source, /<img class="product-image"/);
  assert.match(source, /View product and order/);
  assert.doesNotMatch(source, /window\.location\.replace/);
});

test("live sitemap includes the digital service landing page and published catalogue products", async () => {
  const source = await read("functions/sitemap.xml.js");
  assert.match(source, /https:\/\/arftech\.com\.ng\/digital-services\.html/);
  assert.match(source, /public\/catalogue\/products/);
  assert.match(source, /store\/share\//);
  assert.match(source, /application\/xml/);
  await assert.rejects(access(new URL("../sitemap.xml", import.meta.url)));
});

test("robots policy allows crawlers and advertises the canonical sitemap", async () => {
  const robots = await read("robots.txt");
  assert.match(robots, /User-agent: Applebot[\\s\\S]*Allow: \\//);\n  assert.match(robots, /User-agent: \\*/);
  assert.ok(robots.includes("Allow: /"));\n  const indexNowWorkflow = await read(".github/workflows/indexnow.yml");\n  assert.match(indexNowWorkflow, /api\\.indexnow\\.org\\/indexnow/);\n  assert.match(indexNowWorkflow, /sitemap\\.xml/);\n  assert.match(indexNowWorkflow, /workflow_run/);
  assert.match(robots, /Sitemap: https:\/\/arftech\.com\.ng\/sitemap\.xml/);
});

test("ArfDigital Service landing page has searchable service content and canonical metadata", async () => {
  const page = await read("digital-services.html");
  assert.match(page, /<title>ArfDigital Service/);
  assert.match(page, /rel="canonical" href="https:\/\/arftech\.com\.ng\/digital-services\.html"/);
  assert.match(page, /Online Airtime Services/);
  assert.match(page, /Online Mobile Data Services/);
  assert.match(page, /Open ArfDigital Service/);
});
