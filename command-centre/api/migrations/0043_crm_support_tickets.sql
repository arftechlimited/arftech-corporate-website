BEGIN;

CREATE TABLE crm_support_tickets (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  division_id varchar(160),
  ticket_number varchar(64) NOT NULL,
  category varchar(24) NOT NULL CHECK (category IN ('general','product','service','technical','billing','delivery','other')),
  subject varchar(200) NOT NULL,
  description varchar(4000) NOT NULL,
  customer_name varchar(160) NOT NULL,
  customer_email varchar(254),
  customer_phone varchar(40),
  priority varchar(12) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status varchar(24) NOT NULL DEFAULT 'new' CHECK (status IN ('new','open','pending_customer','resolved','closed')),
  assigned_to_user_id uuid,
  resolution varchar(3000),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_crm_support_ticket_number UNIQUE (organisation_id,ticket_number),
  CONSTRAINT fk_crm_support_ticket_creator FOREIGN KEY (organisation_id,created_by_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id),
  CONSTRAINT fk_crm_support_ticket_assignee FOREIGN KEY (organisation_id,assigned_to_user_id)
    REFERENCES organisation_memberships(organisation_id,user_id)
);

CREATE INDEX idx_crm_support_tickets_queue
  ON crm_support_tickets (organisation_id,status,priority,updated_at DESC);

CREATE INDEX idx_crm_support_tickets_assignee
  ON crm_support_tickets (organisation_id,assigned_to_user_id,status)
  WHERE assigned_to_user_id IS NOT NULL;

COMMIT;
