-- Immutable ID Finder grant proposals bound to tenant-scoped approval requests.
-- This migration creates storage only; it does not enable customer services or issue grants.
BEGIN;

CREATE TABLE idfinder_grant_proposals (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  requested_by_user_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  grant_payload jsonb NOT NULL
    CHECK (jsonb_typeof(grant_payload) = 'object'),
  proposal_sha256 char(64) NOT NULL
    CHECK (proposal_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'consumed', 'cancelled')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_idfinder_grant_proposal_requester
    FOREIGN KEY (organisation_id, requested_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_idfinder_grant_proposal_approval
    FOREIGN KEY (approval_id, organisation_id)
    REFERENCES approvals(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT uq_idfinder_grant_proposal_approval UNIQUE (approval_id),
  CONSTRAINT ck_idfinder_grant_proposal_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_idfinder_grant_proposals_org_status
  ON idfinder_grant_proposals (organisation_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_idfinder_grant_proposal_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
     OR NEW.requested_by_user_id IS DISTINCT FROM OLD.requested_by_user_id
     OR NEW.approval_id IS DISTINCT FROM OLD.approval_id
     OR NEW.grant_payload IS DISTINCT FROM OLD.grant_payload
     OR NEW.proposal_sha256 IS DISTINCT FROM OLD.proposal_sha256
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'idfinder_grant_proposal_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('approved','rejected','expired','cancelled'))
       OR (OLD.status = 'approved' AND NEW.status IN ('consumed','expired','cancelled'))
     ) THEN
    RAISE EXCEPTION 'idfinder_grant_proposal_status_transition_invalid';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_idfinder_grant_proposal_immutable
BEFORE UPDATE ON idfinder_grant_proposals
FOR EACH ROW EXECUTE FUNCTION prevent_idfinder_grant_proposal_mutation();

COMMENT ON TABLE idfinder_grant_proposals IS
  'Immutable ID Finder grant payload and canonical digest bound to a two-stage approval. No capability or customer service is issued by this table.';

COMMIT;
