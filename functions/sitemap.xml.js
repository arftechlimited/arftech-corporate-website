const CATALOGUE_URL = "https://catalogue-api.arftech.com.ng/public/catalogue/products";
const STATIC_URLS = [
  "https://arftech.com.ng/",
  "https://arftech.com.ng/about.html",
  "https://arftech.com.ng/services.html",
  "https://arftech.com.ng/digital-services.html",
  "https://arftech.com.ng/contact.html",
  "https://arftech.com.ng/store.html",
  "https://arftech.com.ng/account.html",
  "https://arftech.com.ng/approach.html",
  "https://arftech.com.ng/privacy.html"
];

const xmlEscape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
}[char]));

export async function onRequestGet() {
  const urls = new Set(STATIC_URLS);
  let catalogueIncluded = false;

  try {
    const response = await fetch(CATALOGUE_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.products)) {
        for (const product of data.products) {
          const id = String(product?.id || "").trim();
          if (!id || id.length > 160) continue;
          urls.add("https://arftech.com.ng/store/share/" + encodeURIComponent(id));
        }
        catalogueIncluded = true;
      }
    }
  } catch {
    // Keep stable site URLs available if the catalogue service is temporarily offline.
  }

  const body = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    [...urls].map((url) => "<url><loc>" + xmlEscape(url) + "</loc></url>").join("") +
    "</urlset>";

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": catalogueIncluded ? "public, max-age=300, s-maxage=900, stale-while-revalidate=3600" : "public, max-age=60, s-maxage=300",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
