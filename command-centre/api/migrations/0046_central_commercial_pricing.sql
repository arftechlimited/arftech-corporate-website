-- Central ARFTECH pricing control for API services and Unique Store products.
-- Stores amounts in NGN kobo; customer APIs must expose selling_price_minor only.
BEGIN;

CREATE TABLE commercial_pricing (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  item_type text NOT NULL CHECK (item_type IN ('service','product')),
  item_key text NOT NULL CHECK (length(trim(item_key)) BETWEEN 1 AND 180),
  item_name text NOT NULL CHECK (length(trim(item_name)) BETWEEN 2 AND 180),
  provider_cost_minor bigint NOT NULL CHECK (provider_cost_minor >= 0),
  markup_type text NOT NULL DEFAULT 'fixed'
    CHECK (markup_type IN ('fixed','percentage','manual')),
  markup_value numeric(14,4) NOT NULL DEFAULT 0 CHECK (markup_value >= 0),
  selling_price_minor bigint NOT NULL CHECK (selling_price_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  is_active boolean NOT NULL DEFAULT true,
  updated_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, item_type, item_key),
  FOREIGN KEY (organisation_id, updated_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CHECK (selling_price_minor >= provider_cost_minor)
);

CREATE TABLE commercial_pricing_defaults (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  item_type text NOT NULL CHECK (item_type IN ('service','product')),
  markup_type text NOT NULL CHECK (markup_type IN ('fixed','percentage')),
  markup_value numeric(14,4) NOT NULL CHECK (markup_value >= 0),
  updated_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, item_type),
  FOREIGN KEY (organisation_id, updated_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE INDEX commercial_pricing_active_idx
  ON commercial_pricing (organisation_id, item_type, item_name)
  WHERE is_active = true;

COMMENT ON TABLE commercial_pricing IS
  'Internal-only supplier costs, markup rules and approved NGN customer selling prices. Never expose this table directly to public/customer APIs.';
COMMENT ON COLUMN commercial_pricing.provider_cost_minor IS
  'Supplier/provider cost in kobo; restricted to authorised Command Centre roles.';
COMMENT ON COLUMN commercial_pricing.markup_value IS
  'Fixed markup in kobo for fixed mode; percentage in basis points for percentage mode; final selling price is stored separately.';
COMMENT ON COLUMN commercial_pricing.selling_price_minor IS
  'Approved customer selling price in kobo. Customer-facing services must expose this field only.';
COMMENT ON TABLE commercial_pricing_defaults IS
  'Default markup policy for new API services and Store products; item-specific rules take precedence.';

COMMIT;
