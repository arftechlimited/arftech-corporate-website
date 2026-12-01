# Product catalogue — implementation contract

## Media and storage
- Each product supports up to three external HTTPS image URLs in `catalogue_products.image_urls`.
- Each product supports one optional external HTTPS video URL in `catalogue_products.video_url`.
- Product brochures are stored as external HTTPS URLs in `catalogue_products.brochure_url`.
- No image, video, or PDF binaries are written to the website server or PostgreSQL.
- The product editor previews image links; the current video field provides a link for manual verification rather than embedded playback. Keep no more than three image links and one video link.
- Use approved stable image/video hosting. Cloudflare R2 can be added later for company-controlled media; it is not required for URL-first launch.
- Video playback should be embedded only from supported trusted providers or safe direct video URLs; do not fetch arbitrary remote URLs server-side.

## Current implementation milestone
- The Command Centre now has a Product catalogue workspace with a draft-entry form, three image URL slots, an optional video URL, image previews, and a product list.
- Authenticated API endpoints support tenant-scoped product listing, draft creation, and submit / approve / reject / publish / unpublish transitions. Mutations check active organisation membership and write an audit event in the same database transaction.\n- The public read endpoint is `GET /public/catalogue/products`; it returns only approved and published products for the active `arftech-limited` organisation. The storefront reads this endpoint and displays all four categories, product imagery, descriptions, prices where supplied, and brochure links.
- The API validates public HTTPS media links and rejects common local/private network hosts. It does not fetch remote URLs.
- Product editing and the unauthenticated public storefront read endpoint remain to be implemented. The current Command Centre includes staff submit-for-review and administrator review / publishing controls.

## Roles and workflow
- `staff`, `division_lead`, `project_manager`, `executive`, and `super_admin` may create and edit catalogue drafts only when they have an active ARFTECH organisation membership.
- Staff may submit drafts for review but cannot approve or publish them.
- Only `super_admin` may approve, reject, publish, or unpublish products in the current API implementation.
- Public catalogue queries must return only approved and published products.
- Every mutation must write a tenant-scoped audit event.
- A product edited after approval must return to review before the changed version is published.

## Payment safety
- Payment is disabled by default.
- Enabling payment requires a verified product, a positive NGN price, approved workflow status, and publication.
- This schema does not configure a payment processor or make checkout live.

## Database rollout
- Migration `0026_product_catalog.sql` creates the catalogue table and constraints, including the three-image limit and optional video URL.
- This migration is not applied to any database by this commit. Production rollout requires an approved database, verified backup, and the existing controlled migration procedure.
- The public Unique Store now reads approved and published product records through the public endpoint. The enquiry modal prepares a message in the customer's email application addressed to `info@arftech.com.ng`; it does not yet save enquiries directly to the CRM or send email automatically. The form includes quotation, availability, booking/demo, urgent request, advice and business-discussion options. `Pay Now` remains disabled because a secure checkout provider is not yet integrated.\n- Public catalogue route tests cover the approved/published tenant query, returned product projection, and unavailable-database fail-closed responses. The GitHub Actions workflow is configured to type-check, test, and build on relevant pushes; confirm its run result before release.\n- The storefront API origin is currently configured as `https://arftech-command-centre-shq5.onrender.com`; CORS allows read-only GET/HEAD access from `https://arftech.com.ng`. Confirm the Render service hostname and production origin before rollout.\n- The current migration is not applied and the recent UI/API changes have not yet passed a build or runtime test.
