const CATALOGUE_ORIGINS = [
  "https://catalogue-api.arftech.com.ng",
  "https://api.arftech.com.ng"
];

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[char]));

const safeJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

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
        const id = source.pathname.match(/\\/file\\/d\\/([^/]+)/)?.[1] || source.searchParams.get("id");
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

  const name = String(product.name || "ARFTECH product").replace(/\\s+/g, " ").trim().slice(0, 180);
  const longDescription = String(product.description || "Explore this product on ARFTECH UNIQUE STORE. View product details and available order options.")
    .replace(/\\s+/g, " ").trim().slice(0, 2000);
  const description = longDescription.slice(0, 260);
  const price = Number(product.price);
  const hasPrice = Number.isFinite(price) && price > 0;
  const hasKnownStock = product.stockQuantity !== null && product.stockQuantity !== undefined &&
    Number.isFinite(Number(product.stockQuantity)) && Number.isInteger(Number(product.stockQuantity)) && Number(product.stockQuantity) >= 0;
  const stockQuantity = hasKnownStock ? Number(product.stockQuantity) : null;
  const summary = hasPrice ? description + " Price: NGN " + price.toLocaleString("en-NG") + "." : description;
  const images = imageCandidates(product);
  const url = "https://arftech.com.ng/store/share/" + encodeURIComponent(id);
  const destination = "/store.html?product=" + encodeURIComponent(id) + "#catalogue";
  const title = name + " | ARFTECH UNIQUE STORE";
  const category = typeof product.category === "string" ? product.category :
    (product.category && typeof product.category.name === "string" ? product.category.name : "");
  const brandName = typeof product.brand === "string" ? product.brand :
    (typeof product.manufacturer === "string" ? product.manufacturer : "");
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": name,
    "description": longDescription,
    "url": url,
    ...(images.length ? { "image": images } : {}),
    ...(String(product.id || "").trim() ? { "sku": String(product.id) } : {}),
    ...(category ? { "category": category } : {}),
    ...(brandName ? { "brand": { "@type": "Brand", "name": brandName } } : {}),
    ...(hasPrice ? {
      "offers": {
        "@type": "Offer",
        "url": url,
        "priceCurrency": "NGN",
        "price": price.toFixed(2),
        "seller": { "@type": "Organization", "name": "ARFTECH LIMITED", "url": "https://arftech.com.ng/" },
        ...(hasKnownStock ? { "availability": stockQuantity > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" } : {})
      }
    } : {})
  };
  const imageTags = images.map((image, index) =>
    '<meta property="og:image" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:secure_url" content="' + escapeHtml(image) + '">' +
    '<meta property="og:image:alt" content="' + escapeHtml(name) + '">' +
    (index === 0 ? '<meta name="twitter:image" content="' + escapeHtml(image) + '"><meta name="twitter:image:alt" content="' + escapeHtml(name) + '">' : "")
  ).join("\\n");
  const stockText = hasKnownStock
    ? (stockQuantity > 0 ? '<p class="stock in-stock">In stock</p>' : '<p class="stock out-stock">Currently out of stock</p>')
    : "";
  const imageMarkup = images.length
    ? '<img class="product-image" src="' + escapeHtml(images[0]) + '" alt="' + escapeHtml(name) + '" fetchpriority="high">'
    : '<div class="product-image-placeholder" role="img" aria-label="Product image unavailable">ARFTECH STORE</div>';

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
<script type="application/ld+json">${safeJson(productSchema)}</script>
<style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f4f8f4;color:#14251a;font:16px/1.6 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.wrap{width:min(980px,calc(100% - 32px));margin:28px auto 52px}.brand{display:inline-flex;align-items:center;gap:8px;color:#08723a;font-size:13px;font-weight:800;letter-spacing:.08em;text-decoration:none}.card{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(20px,4vw,42px);margin-top:18px;padding:clamp(18px,4vw,38px);border:1px solid #dce9de;border-radius:20px;background:#fff;box-shadow:0 12px 36px #10201712}.media{min-width:0;align-self:start}.product-image,.product-image-placeholder{display:grid;width:100%;aspect-ratio:1/1;object-fit:contain;border-radius:13px;background:#f5f8f5}.product-image-placeholder{place-items:center;color:#758477;font-weight:800;letter-spacing:.12em}.copy{min-width:0;align-self:center}h1{margin:0 0 12px;font-size:clamp(24px,4vw,36px);line-height:1.16;letter-spacing:-.04em}.description{color:#526155;white-space:pre-line}.price{margin:18px 0 4px;color:#08723a;font-size:clamp(22px,3vw,29px);font-weight:800}.stock{margin:4px 0 14px;font-size:13px;font-weight:700}.in-stock{color:#08723a}.out-stock{color:#a23b32}.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}.actions a{display:inline-flex;justify-content:center;align-items:center;min-height:46px;padding:11px 17px;border-radius:9px;background:#08723a;color:#fff;font-weight:750;text-decoration:none}.actions a.secondary{border:1px solid #dce5dc;background:#fff;color:#26372b}.note{margin-top:18px;color:#778379;font-size:12px}@media(max-width:650px){.wrap{margin:18px auto 34px}.card{grid-template-columns:1fr;gap:18px;padding:16px}.media{max-width:520px;width:100%;margin:auto}.product-image,.product-image-placeholder{max-height:420px}.copy{align-self:start}.actions a{flex:1 1 100%}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
</head>
<body>
<main class="wrap">
<a class="brand" href="https://arftech.com.ng/">ARFTECH LIMITED <span aria-hidden="true">/</span> UNIQUE STORE</a>
<article class="card">
<div class="media">${imageMarkup}</div>
<div class="copy">
<h1>${escapeHtml(name)}</h1>
<p class="description">${escapeHtml(longDescription)}</p>
${hasPrice ? '<p class="price">₦' + price.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</p>' : ""}
${stockText}
<div class="actions"><a href="${escapeHtml(destination)}">View product and order</a><a class="secondary" href="/store.html">Explore ARFTECH Store</a></div>
<p class="note">Product information and availability are confirmed on the ARFTECH Store before checkout.</p>
</div>
</article>
</main>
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
