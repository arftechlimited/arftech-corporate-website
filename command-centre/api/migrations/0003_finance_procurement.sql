-- ARFTECH Command Centre finance and procurement foundation.
-- Review and apply only after the organisation, membership and approval migrations
-- have been applied in a backed-up non-production environment.

BEGIN;

CREATE TABLE suppliers (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  name text NOT NULL,
  email text,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, name),
  UNIQUE (id, organisation_id),
  CONSTRAINT fk_suppliers_creator_membership
    FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

CREATE TABLE finance_budgets (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  fiscal_year integer NOT NULL CHECK (fiscal_year BETWEEN 2020 AND 2100),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  allocated_amount numeric(14,2) NOT NULL CHECK (allocated_amount >= 0),
  committed_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (committed_amount >= 0),
  spent_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, division_id, fiscal_year, currency),
  CHECK (spent_amount <= committed_amount),
  CONSTRAINT fk_budgets_creator_membership
    FOREIGN KEY (organisation_id, created_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id)
);

ALTER TABLE approvals
  ADD CONSTRAINT uq_approvals_id_organisation UNIQUE (id, organisation_id);

CREATE TABLE purchase_requisitions (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  reference_code text NOT NULL,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  supplier_id uuid,
  title text NOT NULL,
  justification text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'cancelled')),
  requested_by_user_id uuid NOT NULL,
  approval_id uuid REFERENCES approvals(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, reference_code),
  CONSTRAINT fk_requisitions_supplier_tenant
    FOREIGN KEY (supplier_id, organisation_id)
    REFERENCES suppliers(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_requisitions_requester_membership
    FOREIGN KEY (organisation_id, requested_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_requisitions_approval_tenant
    FOREIGN KEY (approval_id, organisation_id)
    REFERENCES approvals(id, organisation_id) ON DELETE RESTRICT
);

CREATE TABLE expenses (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  division_id text NOT NULL REFERENCES divisions(id) ON DELETE RESTRICT,
  reference_code text NOT NULL,
  description text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  expense_date date NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'approved', 'rejected', 'paid', 'cancelled')),
  submitted_by_user_id uuid NOT NULL,
  approval_id uuid REFERENCES approvals(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, reference_code),
  CONSTRAINT fk_expenses_submitter_membership
    FOREIGN KEY (organisation_id, submitted_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id),
  CONSTRAINT fk_expenses_approval_tenant
    FOREIGN KEY (approval_id, organisation_id)
    REFERENCES approvals(id, organisation_id) ON DELETE RESTRICT
);

CREATE INDEX idx_suppliers_org_status ON suppliers (organisation_id, status, name);
CREATE INDEX idx_budgets_org_year_division ON finance_budgets (organisation_id, fiscal_year, division_id);
CREATE INDEX idx_requisitions_org_status ON purchase_requisitions (organisation_id, status, created_at DESC);
CREATE INDEX idx_requisitions_division ON purchase_requisitions (organisation_id, division_id, status);
CREATE INDEX idx_expenses_org_date ON expenses (organisation_id, expense_date DESC);
CREATE INDEX idx_expenses_org_status ON expenses (organisation_id, status, created_at DESC);



-- Keep procurement status and division budget commitments in sync with the
-- approval decision in the same transaction. A missing/insufficient budget
-- rejects the approval transaction rather than silently overspending.
CREATE FUNCTION sync_purchase_requisition_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  requisition purchase_requisitions%ROWTYPE;
  budget_rows integer;
BEGIN
  IF NEW.status = OLD.status OR NEW.resource_type <> 'purchase_requisition' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO requisition
  FROM purchase_requisitions
  WHERE id::text = NEW.resource_id
    AND organisation_id = NEW.organisation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'approved' THEN
    UPDATE finance_budgets
       SET committed_amount = committed_amount + requisition.amount,
           updated_at = now()
     WHERE organisation_id = requisition.organisation_id
       AND division_id = requisition.division_id
       AND fiscal_year = EXTRACT(YEAR FROM requisition.created_at)::integer
       AND currency = requisition.currency
       AND committed_amount + requisition.amount <= allocated_amount;
    GET DIAGNOSTICS budget_rows = ROW_COUNT;
    IF budget_rows <> 1 THEN
      RAISE EXCEPTION 'No sufficient approved budget for requisition %', requisition.reference_code
        USING ERRCODE = 'check_violation';
    END IF;
    UPDATE purchase_requisitions SET status = 'approved', updated_at = now()
     WHERE id = requisition.id;
  ELSIF NEW.status = 'rejected' THEN
    UPDATE purchase_requisitions SET status = 'rejected', updated_at = now()
     WHERE id = requisition.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_purchase_requisition_approval
AFTER UPDATE OF status ON approvals
FOR EACH ROW
WHEN (OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected'))
EXECUTE FUNCTION sync_purchase_requisition_approval();

COMMENT ON TABLE finance_budgets IS
  'Division budget allocations. Monetary values use numeric(14,2), never floating-point storage.';
COMMENT ON TABLE purchase_requisitions IS
  'Procurement requests link to a tenant-scoped approval record before commitment.';
COMMENT ON TABLE expenses IS
  'Submitted expenses remain distinct from approved purchase commitments and paid expenses.';

COMMIT;
