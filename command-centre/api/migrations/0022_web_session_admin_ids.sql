-- Stable, non-secret identifiers for administrative session management.
BEGIN;
ALTER TABLE web_sessions
  ADD COLUMN session_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE web_sessions
  ADD CONSTRAINT uq_web_sessions_session_id UNIQUE (session_id);
CREATE INDEX idx_web_sessions_admin_listing
  ON web_sessions(identity_provider,identity_subject,created_at DESC);
COMMENT ON COLUMN web_sessions.session_id IS
  'Non-secret administrative identifier. Never exposes the session-token digest.';
COMMIT;
