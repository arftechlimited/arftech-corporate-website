-- ARFTECH product catalogue foundation.
-- Product media is URL-based: no product image, video, or brochure binaries are stored in PostgreSQL.
-- Publishing is a separate approval action; staff submissions remain private until approved.
BEGIN;

CREATE TABLE catalogue_products (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK (category IN (
    'Agriculture',
    'Health and wellness',
    'Phones and accessories',
    'ICT infrastructure'
  )),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 180),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 10 AND 4000),
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(specifications) = 'object'),
  image_urls text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(image_urls) <= 3),
  video_url text,
  brochure_url text,
  price numeric(14,2),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  availability text NOT NULL DEFAULT 'on_request'
    CHECK (availability IN ('in_stock','limited','out_of_stock','on_request')),
  verified boolean NOT NULL DEFAULT false,
  payment_enabled boolean NOT NULL DEFAULT false,
  workflow_status text NOT NULL DEFAULT 'draft'
    CHECK (workflow_status IN ('draft','pending_review','approved','rejected','archived')),
  is_published boolean NOT NULL DEFAULT false,
  rejection_note text,
  created_by_user_id uuid NOT NULL,
  updated_by_user_id uuid NOT NULL,
  approved_by_user_id uuid,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organisation_id),
  CONSTRAINT fk_catalogue_products_creator
    FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_catalogue_products_updater
    FOREIGN KEY (organisation_id, updated_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_catalogue_products_approver
    FOREIGN KEY (organisation_id, approved_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK (price IS NULL OR price > 0),
  CHECK (NOT payment_enabled OR (verified AND price IS NOT NULL AND workflow_status = 'approved' AND is_published)),
  CHECK (NOT is_published OR (workflow_status = 'approved' AND approved_at IS NOT NULL AND approved_by_user_id IS NOT NULL)),
  CHECK ((approved_at IS NULL AND approved_by_user_id IS NULL) OR (approved_at IS NOT NULL AND approved_by_user_id IS NOT NULL)),
  CHECK (published_at IS NULL OR is_published)
);

CREATE INDEX idx_catalogue_products_public
  ON catalogue_products (organisation_id, category, published_at DESC)
  WHERE is_published = true AND workflow_status = 'approved';

CREATE INDEX idx_catalogue_products_review_queue
  ON catalogue_products (organisation_id, workflow_status, updated_at DESC);

CREATE INDEX idx_catalogue_products_creator
  ON catalogue_products (organisation_id, created_by_user_id, updated_at DESC);

COMMENT ON TABLE catalogue_products IS
  'Tenant-scoped ARFTECH catalogue. Up to three images, one video, and brochures use external HTTPS URLs; binary media is not stored in the application database.';
COMMENT ON COLUMN catalogue_products.image_urls IS
  'Ordered external image URLs. Maximum three. API validation must allow HTTPS only and reject private/local hostnames.';
COMMENT ON COLUMN catalogue_products.video_url IS
  'Optional single external HTTPS video URL. API validation must allow HTTPS only and reject private/local hostnames.';
COMMENT ON COLUMN catalogue_products.video_url IS\n  'Optional single external HTTPS video URL. API validation must allow HTTPS only and reject private/local hostnames.';\nCOMMENT ON COLUMN catalogue_products.brochure_url IS
  'External HTTPS URL to a PDF brochure. The API stores only the link, not the file.';
COMMENT ON COLUMN catalogue_products.payment_enabled IS
  'Payment remains disabled unless price, verification, approval and publication prerequisites are all satisfied.';

COMMIT;
