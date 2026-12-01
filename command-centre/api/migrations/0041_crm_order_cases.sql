BEGIN;

ALTER TABLE crm_orders
  ADD CONSTRAINT crm_orders_id_organisation_unique UNIQUE (id, organisation_id);

CREATE TABLE crm_order_cases (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  order_id uuid NOT NULL,
  case_number varchar(64) NOT NULL,
  case_type varchar(20) NOT NULL CHECK (case_type IN ('return','complaint')),
  reason varchar(160) NOT NULL,
  description varchar(3000) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','under_review','awaiting_customer','resolved','rejected')),
  resolution varchar(3000),
  created_by_user_id uuid NOT NULL REFERENCES platform_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_crm_order_cases_order FOREIGN KEY (order_id, organisation_id)
    REFERENCES crm_orders(id, organisation_id) ON DELETE CASCADE,
  CONSTRAINT uq_crm_order_cases_number UNIQUE (organisation_id, case_number)
);

CREATE INDEX idx_crm_order_cases_order_created
  ON crm_order_cases (organisation_id, order_id, created_at DESC);

CREATE INDEX idx_crm_order_cases_open
  ON crm_order_cases (organisation_id, status, created_at DESC)
  WHERE status NOT IN ('resolved','rejected');

COMMIT;
