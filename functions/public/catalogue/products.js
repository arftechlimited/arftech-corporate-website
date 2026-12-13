export async function onRequest({ request }) {
  if (request.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, {
      status: 405,
      headers: { allow: "GET", "cache-control": "no-store" },
    });
  }

  const incoming = new URL(request.url);
  const upstream = new URL("https://catalogue-api.arftech.com.ng/public/catalogue/products");
  upstream.search = incoming.search;

  try {
    const response = await fetch(upstream, {
      method: "GET",
      headers: { accept: "application/json" },
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "catalogue_preview_unavailable" }, {
      status: 503,
      headers: { "cache-control": "no-store" },
    });
  }
}
