const CATALOGUE_ORIGINS = [
  "https://catalogue-api.arftech.com.ng",
  "https://api.arftech.com.ng"
];
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[char]));
const absoluteImage = (value) => {
  if (typeof value !== "string" || !value.startsWith("https://")) return "";
  try {
    const url = new URL(value);
    if (url.hostname === "drive.google.com") {
      const id = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get("id");
      if (id) return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w1200";
    }
    return url.toString();
  } catch { return ""; }
};
export async function onRequestGet({ params }) {
  const id = String(params.id || "");
  if (!id || id.length > 160) return new Response("Product not found", { status: 404 });
  let product = null;
  for (const origin of CATALOGUE_ORIGINS) {
    try {
      const response = await fetch(origin + "/public/catalogue/products", {
        headers: { Accept: "application/json" },
        cf: { cacheTtl: 45, cacheEverything: true }
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (Array.isArray(data.products)) {
        product = data.products.find((item) => String(item.id) === id) || null;
        if (product) break;
      }
    } catch {}
  }
  if (!product) return new Response("This product is currently unavailable.", {
    status: 404, headers: { "Cache-Control": "public, max-age=30" }
  });
  const name = String(product.name || "ARFTECH product").slice(0, 180);
  const description = String(product.description || "View product details and available order options on ARFTECH UNIQUE STORE.")
    .replace(/\s+/g, " ").slice(0, 260);
  const price = Number(product.price);
  const summary = Number.isFinite(price) && price > 0
    ? description + " Price: NGN " + price.toLocaleString("en-NG") + "."
    : description;
  const image = Array.isArray(product.imageUrls) ? absoluteImage(product.imageUrls[0]) : "";
  const url = "https://arftech.com.ng/store/share/" + encodeURIComponent(id);
  const destination = "/store.html?product=" + encodeURIComponent(id) + "#catalogue";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(name)} | ARFTECH UNIQUE STORE</title>
<meta name="description" content="${escapeHtml(summary)}">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="product"><meta property="og:site_name" content="ARFTECH UNIQUE STORE">
<meta property="og:title" content="${escapeHtml(name)} | ARFTECH UNIQUE STORE">
<meta property="og:description" content="${escapeHtml(summary)}"><meta property="og:url" content="${escapeHtml(url)}">
${image ? '<meta property="og:image" content="' + escapeHtml(image) + '"><meta property="og:image:secure_url" content="' + escapeHtml(image) + '"><meta property="og:image:alt" content="' + escapeHtml(name) + '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + escapeHtml(image) + '">' : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${escapeHtml(name)} | ARFTECH UNIQUE STORE"><meta name="twitter:description" content="${escapeHtml(summary)}">
<meta http-equiv="refresh" content="1;url=${escapeHtml(destination)}">
<style>body{margin:0;background:#f4f8f4;color:#14251a;font:16px system-ui,sans-serif;display:grid;min-height:100vh;place-items:center}.card{max-width:480px;margin:24px;padding:28px;border:1px solid #dce9de;border-radius:18px;background:#fff;box-shadow:0 12px 36px #10201712}a{color:#08723a;font-weight:700}</style></head>
<body><main class="card"><h1>${escapeHtml(name)}</h1><p>${escapeHtml(summary)}</p><p>Opening the product page and order options…</p><a href="${escapeHtml(destination)}">Continue to ARFTECH Store</a></main>
<script>location.replace(${JSON.stringify(destination).replace(/</g,"\\u003c")});</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
