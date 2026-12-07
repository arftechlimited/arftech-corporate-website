-- Governed collection points and logistics partners for Store fulfilment.
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_collection_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  address text NOT NULL CHECK (length(trim(address)) BETWEEN 5 AND 300),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 2 AND 100),
  state text NOT NULL CHECK (length(trim(state)) BETWEEN 2 AND 80),
  postcode text,
  contact_name text,
  contact_phone text,
  operating_hours text,
  status text NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval','approved','suspended','rejected')),
  is_active boolean NOT NULL DEFAULT false,
  created_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'approved' AND is_active = true AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
      OR (status <> 'approved' AND is_active = false))
);

CREATE INDEX IF NOT EXISTS store_collection_points_status_idx
  ON public.store_collection_points(status, state, city);

CREATE TABLE IF NOT EXISTS public.store_logistics_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL CHECK (length(trim(legal_name)) BETWEEN 2 AND 160),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 2 AND 120),
  service_areas text[] NOT NULL DEFAULT '{}',
  service_levels text[] NOT NULL DEFAULT '{}',
  contact_name text NOT NULL CHECK (length(trim(contact_name)) BETWEEN 2 AND 120),
  contact_email text,
  contact_phone text NOT NULL CHECK (length(trim(contact_phone)) BETWEEN 7 AND 40),
  agreement_reference text,
  insurance_reference text,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','approved','suspended','rejected')),
  is_active boolean NOT NULL DEFAULT false,
  created_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'approved' AND is_active = true AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
      OR (status <> 'approved' AND is_active = false))
);

CREATE INDEX IF NOT EXISTS store_logistics_partners_status_idx
  ON public.store_logistics_partners(status, display_name);

COMMENT ON TABLE public.store_collection_points IS
  'Collection points remain unavailable to customers until an authorised executive approves them.';
COMMENT ON TABLE public.store_logistics_partners IS
  'Logistics partners remain unavailable for assignment until an authorised executive approves them.';

COMMIT;
