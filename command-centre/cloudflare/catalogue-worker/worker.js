import pg from "pg";

const { Client } = pg;
const ALLOWED_ORIGINS = new Set([
  "https://arftech.com.ng",
  "https://www.arftech.com.ng",
  "https://design-premium-store-product.arftech-store-ui-review.pages.dev"
]);
const PUBLIC_PRODUCTS_SQL = `
  SELECT
    p.id,
    p.category,
    p.name,
    p.description,
    p.specifications,
    p.image_urls,
    p.video_url,
    p.brochure_url,
    p.price::text AS price,
    p.currency,
    p.availability,
    COALESCE((SELECT max(l.stock_quantity)
      FROM public.catalogue_product_locations l
      WHERE l.product_id=p.id AND l.is_active=true AND l.stock_quantity>0),0) AS stock_quantity,
    p.customer_minimum_order,
    p.customer_maximum_order,
    p.quantity_pricing_enabled,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'minimumQuantity',t.minimum_quantity,
      'maximumQuantity',t.maximum_quantity,
      'unitPrice',t.unit_price::text)
      ORDER BY t.minimum_quantity DESC)
      FROM public.catalogue_product_price_tiers t
      WHERE t.product_id=p.id AND t.is_active=true),
      '[]'::jsonb) AS pricing_tiers,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'state',l.state,'city',l.city,'stockLocation',l.stock_location,
      'dispatchPoint',l.dispatch_point,'stockQuantity',l.stock_quantity,
       'freeShipping',l.free_shipping,'freeShippingCountry',l.free_shipping_country,
       'freeShippingScope',l.free_shipping_scope,'freeShippingStates',to_jsonb(l.free_shipping_states),
       'freeShippingLgas',l.free_shipping_lgas,
       'deliveryOffers',l.delivery_offers)
      ORDER BY l.state,l.city,l.stock_location)
      FROM public.catalogue_product_locations l
      WHERE l.product_id=p.id AND l.is_active=true AND l.stock_quantity>0),
      '[]'::jsonb) AS dispatch_locations,
    p.verified,
    p.payment_enabled,
    p.workflow_status,
    p.is_published,
    p.created_at,
    p.updated_at
  FROM public.catalogue_products p
  JOIN public.organisations o ON o.id = p.organisation_id
  WHERE o.slug = $1
    AND o.status = 'active'
    AND p.workflow_status = 'approved'
    AND p.is_published = true
    AND p.verified = true
  ORDER BY p.category, p.published_at DESC, p.name ASC
  LIMIT 100
`;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...headers
    }
  });
}

const PUBLIC_SPECIFICATION_KEYS = Object.freeze([
  "brand", "productType", "variant", "model", "material", "colour", "originState",
  "countryManufactured", "countryOfOrigin", "distributedBy", "ingredients",
  "ageSuitability", "ageDetails", "expiryOrShelfLife", "storageInstructions", "warnings",
  "certification", "capacityOrDimensions", "gtin", "netWeightValue", "netWeightUnit",
  "netVolumeValue", "netVolumeUnit", "packQuantity", "packUnit",
  "fullDescription", "keyFeatures", "keyBenefits", "applicationInstructions",
  "safetyInformation"
]);

function publicSpecifications(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(PUBLIC_SPECIFICATION_KEYS
    .filter(key => Object.prototype.hasOwnProperty.call(value, key))
    .map(key => [key, value[key]]));
}

function publicDispatchLocations(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(location => location && typeof location === "object" && location.state && location.city)
    .map(location => ({
      state: location.state,
      city: location.city,
      stockLocation: location.stockLocation || null,
      freeShipping: location.freeShipping === true,
      freeShippingCountry: location.freeShippingCountry || null,
      freeShippingScope: location.freeShippingScope || "none",
      freeShippingStates: Array.isArray(location.freeShippingStates) ? location.freeShippingStates : [],
      freeShippingLgas: location.freeShippingLgas && typeof location.freeShippingLgas === "object" ? location.freeShippingLgas : {}
    }));
}

function productFromRow(row) {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    description: row.description,
    specifications: publicSpecifications(row.specifications),
    imageUrls: row.image_urls,
    videoUrl: row.video_url,
    brochureUrl: row.brochure_url,
    price: row.price,
    currency: row.currency,
    stockQuantity: Number(row.stock_quantity),
    availability: Number(row.stock_quantity) > 0 ? "in_stock" : "out_of_stock",
    customerMinimumOrder: row.customer_minimum_order == null ? null : Number(row.customer_minimum_order),
    customerMaximumOrder: row.customer_maximum_order == null ? null : Number(row.customer_maximum_order),
    quantityPricingEnabled: row.quantity_pricing_enabled === true,
    pricingTiers: Array.isArray(row.pricing_tiers) ? row.pricing_tiers.map(tier => ({
      minimumQuantity: Number(tier.minimumQuantity),
      maximumQuantity: tier.maximumQuantity == null ? null : Number(tier.maximumQuantity),
      unitPrice: Number(tier.unitPrice)
    })) : [],
    dispatchLocations: publicDispatchLocations(row.dispatch_locations),
    paymentEnabled: row.payment_enabled
  };
}

export function createCatalogueWorker({ ClientClass = Client } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const origin = request.headers.get("Origin");
      const corsHeaders = {
        "Vary": "Origin",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Accept, Content-Type"
      };

      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        return json({ error: "origin_not_allowed" }, 403);
      }
      if (origin) corsHeaders["Access-Control-Allow-Origin"] = origin;

      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }

      // The catalogue Worker keeps its dedicated database role read-only.
      // Public enquiry writes are forwarded only to the authenticated-infrastructure
      // Command Centre API, which validates, rate-limits and persists the enquiry.
      if (url.pathname === "/public/catalogue/enquiries" && request.method === "POST") {
        if (!env.ENQUIRY_API || typeof env.ENQUIRY_API.fetch !== "function") {
          return json({ error: "enquiry_service_temporarily_unavailable" }, 503, {
            ...corsHeaders,
            "Cache-Control": "no-store"
          });
        }
        try {
          const upstream = await env.ENQUIRY_API.fetch(new Request(request));
          const headers = new Headers(upstream.headers);
          for (const [name, value] of Object.entries(corsHeaders)) headers.set(name, value);
          headers.set("Cache-Control", "no-store");
          headers.set("X-Content-Type-Options", "nosniff");
          return new Response(upstream.body, {
            status: upstream.status,
            statusText: upstream.statusText,
            headers
          });
        } catch {
          return json({ error: "enquiry_service_temporarily_unavailable" }, 503, {
            ...corsHeaders,
            "Cache-Control": "no-store"
          });
        }
      }

      if (request.method !== "GET") {
        return json({ error: "method_not_allowed" }, 405, corsHeaders);
      }

      if (url.pathname === "/healthz") {
        return json({ status: "ok", service: "arftech-public-catalogue" }, 200, corsHeaders);
      }

      if (url.pathname !== "/public/catalogue/products") {
        return json({ error: "not_found" }, 404, corsHeaders);
      }

      if (!env.HYPERDRIVE?.connectionString) {
        return json({ error: "catalogue_temporarily_unavailable" }, 503, corsHeaders);
      }

      const client = new ClientClass({
        connectionString: env.HYPERDRIVE.connectionString,
        connectionTimeoutMillis: 5000,
        query_timeout: 5000,
        statement_timeout: 5000
      });

      let readOnlyTransactionOpen = false;
      let stage = "connect";
      try {
        await client.connect();
        // Use an explicit read-only transaction even though the catalogue endpoint
        // only executes a fixed SELECT projection. This prevents accidental writes.
        stage = "begin_read_only";
        await client.query("BEGIN READ ONLY");
        readOnlyTransactionOpen = true;
        stage = "select_public_products";
        const result = await client.query(PUBLIC_PRODUCTS_SQL, [
          env.PUBLIC_CATALOGUE_ORGANISATION_SLUG || "arftech-limited"
        ]);
        stage = "map_product_rows";
        const products = result.rows.map(productFromRow);
        stage = "commit_read_only";
        await client.query("COMMIT");
        readOnlyTransactionOpen = false;
        return json({ products }, 200, {
          ...corsHeaders,
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300"
        });
      } catch (error) {
        // Log only safe diagnostic fields; never log the connection string or row data.
        console.error("public_catalogue_query_failed", {
          stage,
          errorName: error?.name || "Error",
          errorCode: typeof error?.code === "string" ? error.code : null
        });
        if (readOnlyTransactionOpen) {
          try { await client.query("ROLLBACK"); } catch { /* ignore rollback errors */ }
        }
        return json({
          error: "public_catalogue_temporarily_unavailable",
          diagnostic: {
            stage,
            errorName: error?.name || "Error",
            errorCode: typeof error?.code === "string" ? error.code : null
          }
        }, 503, corsHeaders);
      } finally {
        try { await client.end(); } catch { /* ignore connection cleanup errors */ }
      }
    }
  };
}

export default createCatalogueWorker();
