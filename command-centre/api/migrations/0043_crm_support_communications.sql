BEGIN;

ALTER TABLE crm_support_tickets
  ADD CONSTRAINT uq_crm_support_tickets_id_organisation UNIQUE (id,organisation_id);

CREATE TABLE crm_support_communications (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  ticket_id uuid NOT NULL,
  channel varchar(24) NOT NULL CHECK (channel IN ('email','phone','whatsapp','internal_note')),
  direction varchar(16) NOT NULL CHECK (direction IN ('inbound','outbound','internal')),
  subject varchar(200),
  message varchar(5000) NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_crm_support_communication_direction CHECK (
    (channel='internal_note' AND direction='internal') OR
    (channel<>'internal_note' AND direction IN ('inbound','outbound'))
  ),
  CONSTRAINT fk_crm_support_communication_ticket FOREIGN KEY (ticket_id,organisation_id)
    REFERENCES crm_support_tickets(id,organisation_id) ON DELETE CASCADE,
  CONSTRAINT fk_crm_support_communication_creator FOREIGN KEY (organisation_id,created_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id)
);

CREATE INDEX idx_crm_support_communications_timeline
  ON crm_support_communications (organisation_id,ticket_id,occurred_at DESC,created_at DESC);

COMMIT;
