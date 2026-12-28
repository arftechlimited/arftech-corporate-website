-- Immutable two-person approval records for ID Finder staff grants.
-- This migration is additive and is not applied automatically by this feature branch.
CREATE TABLE IF NOT EXISTS idfinder_staff_grant_proposals (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL,
  requester_subject varchar(255) NOT NULL,
  recipient_subject varchar(255) NOT NULL,
  grant_payload jsonb NOT NULL,
  grant_payload_sha256 char(64) NOT NULL CHECK (grant_payload_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','approved','rejected','failed')),
  approver_subject varchar(255),
  approval_reason varchar(500),
  proposed_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  platform_grant_id uuid,
  last_error_code varchar(100),
  CONSTRAINT idfinder_staff_grant_proposal_distinct_actors
    CHECK (requester_subject <> recipient_subject),
  CONSTRAINT idfinder_staff_grant_proposal_decision_state CHECK (
    (status = 'pending' AND approver_subject IS NULL AND decided_at IS NULL AND platform_grant_id IS NULL)
    OR (status = 'processing' AND approver_subject IS NOT NULL AND approver_subject <> requester_subject AND decided_at IS NULL)
    OR (status = 'approved' AND approver_subject IS NOT NULL AND approver_subject <> requester_subject AND decided_at IS NOT NULL AND platform_grant_id IS NOT NULL)
    OR (status IN ('rejected','failed') AND approver_subject IS NOT NULL AND approver_subject <> requester_subject AND decided_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idfinder_staff_grant_proposals_org_history
  ON idfinder_staff_grant_proposals(organisation_id, proposed_at DESC);
CREATE INDEX IF NOT EXISTS idfinder_staff_grant_proposals_pending
  ON idfinder_staff_grant_proposals(organisation_id, proposed_at)
  WHERE status = 'pending';

-- The approved grant payload and its digest are immutable after proposal creation.
CREATE OR REPLACE FUNCTION prevent_idfinder_grant_proposal_payload_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.organisation_id IS DISTINCT FROM OLD.organisation_id
     OR NEW.requester_subject IS DISTINCT FROM OLD.requester_subject
     OR NEW.recipient_subject IS DISTINCT FROM OLD.recipient_subject
     OR NEW.grant_payload IS DISTINCT FROM OLD.grant_payload
     OR NEW.grant_payload_sha256 IS DISTINCT FROM OLD.grant_payload_sha256
     OR NEW.proposed_at IS DISTINCT FROM OLD.proposed_at THEN
    RAISE EXCEPTION 'idfinder_grant_proposal_payload_immutable';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS idfinder_staff_grant_proposal_payload_immutable
  ON idfinder_staff_grant_proposals;
CREATE TRIGGER idfinder_staff_grant_proposal_payload_immutable
  BEFORE UPDATE ON idfinder_staff_grant_proposals
  FOR EACH ROW EXECUTE FUNCTION prevent_idfinder_grant_proposal_payload_mutation();

CREATE TABLE IF NOT EXISTS idfinder_staff_grant_proposal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES idfinder_staff_grant_proposals(id),
  event_type text NOT NULL CHECK (event_type IN ('proposed','approval_started','approved','rejected','failed')),
  actor_subject varchar(255) NOT NULL,
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idfinder_staff_grant_proposal_events_history
  ON idfinder_staff_grant_proposal_events(proposal_id, created_at ASC);

CREATE OR REPLACE FUNCTION prevent_idfinder_grant_proposal_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'idfinder_grant_proposal_events_append_only';
END;
$$;
DROP TRIGGER IF EXISTS idfinder_staff_grant_proposal_events_no_update
  ON idfinder_staff_grant_proposal_events;
CREATE TRIGGER idfinder_staff_grant_proposal_events_no_update
  BEFORE UPDATE OR DELETE ON idfinder_staff_grant_proposal_events
  FOR EACH ROW EXECUTE FUNCTION prevent_idfinder_grant_proposal_event_mutation();
