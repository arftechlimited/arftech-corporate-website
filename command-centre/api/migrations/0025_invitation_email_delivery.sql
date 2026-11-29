-- Track transactional invitation email delivery without retaining message content or secrets.
BEGIN;
ALTER TABLE organisation_invitations
  ADD COLUMN email_delivery_status text NOT NULL DEFAULT 'not_configured'
    CHECK (email_delivery_status IN ('not_configured','sent','failed')),
  ADD COLUMN email_provider_message_id text,
  ADD COLUMN email_sent_at timestamptz,
  ADD CONSTRAINT ck_invitation_email_delivery
    CHECK ((email_delivery_status = 'sent') = (email_provider_message_id IS NOT NULL AND email_sent_at IS NOT NULL));
COMMIT;
