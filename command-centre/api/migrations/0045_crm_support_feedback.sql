BEGIN;
CREATE TABLE crm_support_feedback (
 id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 ticket_id uuid NOT NULL,
 rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
 category varchar(32) NOT NULL CHECK (category IN ('staff_service','response_time','product_quality','delivery','resolution','overall','other')),
 customer_name varchar(160) NOT NULL,
 comment varchar(3000),
 received_at timestamptz NOT NULL DEFAULT now(),
 created_by_user_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT uq_crm_support_feedback_ticket UNIQUE (organisation_id,ticket_id),
 CONSTRAINT fk_crm_support_feedback_ticket FOREIGN KEY (ticket_id,organisation_id) REFERENCES crm_support_tickets(id,organisation_id) ON DELETE CASCADE,
 CONSTRAINT fk_crm_support_feedback_creator FOREIGN KEY (organisation_id,created_by_user_id) REFERENCES organisation_memberships(organisation_id,user_id)
);
CREATE INDEX idx_crm_support_feedback_received ON crm_support_feedback (organisation_id,received_at DESC);
COMMIT;
