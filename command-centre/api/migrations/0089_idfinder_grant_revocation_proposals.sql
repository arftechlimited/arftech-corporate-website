-- Dedicated immutable revocation proposals. The grant snapshot and digest
-- must originate from the authenticated private Worker inspection operation.
-- This migration adds storage only; it does not issue capabilities or revoke grants.
BEGIN;

CREATE TABLE idfinder_grant_revocation_proposals (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE RESTRICT,
  requested_by_user_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  grant_id uuid NOT NULL,
  grant_snapshot jsonb NOT NULL
    CHECK (jsonb_typeof(grant_snapshot) = 'object'),
  grant_sha256 char(64) NOT NULL
    CHECK (grant_sha256 ~ '^[0-9a-f]{64}$'),
  reason text NOT NULL
    CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  approval_reference text NOT NULL
    CHECK (length(btrim(approval_reference)) BETWEEN 1 AND 160),
  summary text NOT NULL
    CHECK (length(btrim(summary)) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'consumed', 'cancelled')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_idfinder_grant_revoke_requester
    FOREIGN KEY (organisation_id, requested_by_user_id)
    REFERENCES organisation_memberships(organisation_id, user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_idfinder_grant_revoke_approval
    FOREIGN KEY (approval_id, organisation_id)
    REFERENCES approvals(id, organisation_id) ON DELETE RESTRICT,
  CONSTRAINT uq_idfinder_grant_revoke_approval UNIQUE (approval_id),
  CONSTRAINT ck_idfinder_grant_revoke_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_idfinder_grant_revocations_org_status
  ON idfinder_grant_revocation_proposals (organisation_id, status, created_at DESC);
CREATE INDEX idx_idfinder_grant_revocations_grant
  ON idfinder_grant_revocation_proposals (organisation_id, grant_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_idfinder_grant_revocation_proposal_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
     OR NEW.requested_by_user_id IS DISTINCT FROM OLD.requested_by_user_id
     OR NEW.approval_id IS DISTINCT FROM OLD.approval_id
     OR NEW.grant_id IS DISTINCT FROM OLD.grant_id
     OR NEW.grant_snapshot IS DISTINCT FROM OLD.grant_snapshot
     OR NEW.grant_sha256 IS DISTINCT FROM OLD.grant_sha256
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.approval_reference IS DISTINCT FROM OLD.approval_reference
     OR NEW.summary IS DISTINCT FROM OLD.summary
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'idfinder_grant_revocation_proposal_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('approved','rejected','expired','cancelled'))
       OR (OLD.status = 'approved' AND NEW.status IN ('consumed','expired','cancelled'))
     ) THEN
    RAISE EXCEPTION 'idfinder_grant_revocation_status_transition_invalid';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_idfinder_grant_revocation_proposal_immutable
BEFORE UPDATE ON idfinder_grant_revocation_proposals
FOR EACH ROW EXECUTE FUNCTION prevent_idfinder_grant_revocation_proposal_mutation();

COMMENT ON TABLE idfinder_grant_revocation_proposals IS
  'Immutable tenant-scoped ID Finder grant revocation request bound to a persisted grant snapshot and two-stage approval. Storage only; capability dispatch is separate.';

COMMIT;
