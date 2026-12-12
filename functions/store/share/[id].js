const CATALOGUE_ORIGINS = [
  "https://catalogue-api.arftech.com.ng",
  "https://api.arftech.com.ng"
];

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[char]));

function imageCandidates(product) {
  const raw = Array.isArray(product.imageUrls)
    ? product.imageUrls
    : [product.imageUrl, product.image, product.thumbnailUrl];
  const images = [];
  for (const value of raw) {
    if (typeof value !== "string" || !value.trim()) continue;
    try {
      const source = new URL(value, "https://arftech.com.ng");
      if (source.protocol !== "https:") continue;
      if (source.hostname === "drive.google.com") {
        const id = source.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || source.searchParams.get("id");
        if (id) {
          images.push("https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w1200");
          images.push("https://drive.google.com/uc?export=view&id=" + encodeURIComponent(id));
        }
      } else {
        images.push(source.toString());
      }
    } catch {}
  }
  return [...new Set(images)].slice(0, 8);
}

async function fetchProduct(origin, id) {
  const response = await fetch(origin + "/public/catalogue/products", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cf: { cacheTtl: 60, cacheEverything: true }
  });
  if (!response.ok) throw new Error("Catalogue origin unavailable");
  const data = await response.json();
  if (!Array.isArray(data.products)) throw new Error("Catalogue response was invalid");
  const product = data.products.find((item) => String(item.id) === id);
  if (!product) throw new Error("Product not found at this origin");
  return product;
}

export async function onRequestGet({ params }) {
  const id = String(params.id || "");
  if (!id || id.length > 160) return new Response("Product not found", { status: 404 });
  let product;
  try {
    product = await Promise.any(CATALOGUE_ORIGINS.map((origin) => fetchProduct(origin, id)));
  } catch {
    return new Response("This product is temporarily unavailable. Please open the ARFTECH Store.", {
      status: 404,
      headers: { "Cache-Control": "public, max-age=30", "X-Content-Type-Options": "nosniff" }
    });
  }

  const name = String(product.name || "ARFTECH product").replace(/\s+/g, " ").trim().slice(0, 180);
  const description = String(product.description || "Explore this product on ARFTECH UNIQUE STORE. View product details and available order options.")
    .replace(/\s+/g, " ").trim().slice(0, 260);
  const price = Number(product.price);
  const hasPrice = Number.isFinite(price) && price > 0;
  const summary = hasPrice
    ? description + " Price: NGN " + price.toLocaleString("en-NG") + "."
    : description;
  const images = imageCandidates(product);
  const url = "https://arftech.com.ng/store/share/" + encodeURIComponent(id) + "?v=2";
  const destination = "/store.html?product=" + encodeURIComponent(id) + "#catalogue";
  const title = name + " | ARFTECH UNIQUE STORE";
  const imageTags = images.map((image, index) =>
    '<meta property="og:image" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:secure_url" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:alt" content="' + escapeHtml(name) + '">' +
    (index === 0 ? '<meta name="twitter:image" content="' + escapeHtml(image) + '"><meta name="twitter:image:alt" content="' + escapeHtml(name) + '">' : "")
  ).join("\n");

  const html = `<!doctype html>
<html lang="en-NG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(summary)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="ARFTECH UNIQUE STORE">
<meta property="og:locale" content="en_NG">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(summary)}">
<meta property="og:url" content="${escapeHtml(url)}">
${imageTags}
${hasPrice ? '<meta property="product:price:amount" content="' + price.toFixed(2) + '"><meta property="product:price:currency" content="NGN">' : ""}
<meta name="twitter:card" content="${images.length ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(summary)}">
<meta name="theme-color" content="#08723a">
<style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f4f8f4;color:#14251a;font:16px system-ui,-apple-system,sans-serif;display:grid;min-height:100vh;place-items:center}.card{width:min(480px,calc(100% - 32px));margin:24px;padding:28px;border:1px solid #dce9de;border-radius:18px;background:#fff;box-shadow:0 12px 36px #10201712}h1{font-size:22px;line-height:1.25}p{line-height:1.6;color:#526155}a{display:inline-flex;margin-top:12px;padding:11px 16px;border-radius:9px;background:#08723a;color:#fff;font-weight:700;text-decoration:none}
</style>
</head>
<body>
<main class="card">
<h1>${escapeHtml(name)}</h1>
<p>${escapeHtml(summary)}</p>
<p>Opening the exact product page and its order options…</p>
<a href="${escapeHtml(destination)}">View product and order</a>
</main>
<script>window.location.replace(${JSON.stringify(destination).replace(/</g, "\\u003c")});</script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=900, stale-while-revalidate=3600",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    }
  });
}
