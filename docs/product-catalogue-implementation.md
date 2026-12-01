# Product catalogue — implementation contract

## Media and storage
- Each product supports up to three external HTTPS image URLs in `catalogue_products.image_urls`.
- Each product supports one optional external HTTPS video URL in `catalogue_products.video_url`.
- Product brochures are stored as external HTTPS URLs in `catalogue_products.brochure_url`.
- No image, video, or PDF binaries are written to the website server or PostgreSQL.
- The product editor should preview all three image slots and the video, permit no more than three image links and one video link, and show a safe placeholder when a link fails.
- Use approved stable image/video hosting. Cloudflare R2 can be added later for company-controlled media; it is not required for URL-first launch.
- Video playback should be embedded only from supported trusted providers or safe direct video URLs; do not fetch arbitrary remote URLs server-side.

## Current implementation milestone\n- The Command Centre now has a Product catalogue workspace with a draft-entry form, three image URL slots, an optional video URL, image previews, and a product list.\n- Authenticated API endpoints support tenant-scoped product listing and draft creation. Creation checks for an active organisation membership and writes an audit event in the same database transaction.\n- The API validates public HTTPS media links and rejects common local/private network hosts. It does not fetch remote URLs.\n- Approval, editing, rejection, publishing, and the public storefront read endpoint remain to be implemented.\n\n## Roles and workflow
- `staff`, `division_lead`, `project_manager`, `executive`, and `super_admin` may create and edit catalogue drafts only when they have an active ARFTECH organisation membership.
- Staff may submit drafts for review but cannot approve or publish them.
- Only `executive` and `super_admin` may approve, reject, publish, or unpublish products.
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
- The public Unique Store remains a brochure/enquiry experience until the authenticated product manager, API and public read endpoint are integrated and tested.
