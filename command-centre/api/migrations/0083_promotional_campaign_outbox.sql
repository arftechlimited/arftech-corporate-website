-- Durable, idempotent delivery queue for published homepage promotions.
-- Rows are created only for currently active published posts; the scheduled
-- dispatcher also discovers posts whose starts_at becomes due later.
CREATE TABLE IF NOT EXISTS promotional_campaign_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL UNIQUE REFERENCES promotional_posts(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text,
  recipient_count integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS promotional_campaign_outbox_due
  ON promotional_campaign_outbox (next_attempt_at, created_at)
  WHERE status IN ('pending','processing');
