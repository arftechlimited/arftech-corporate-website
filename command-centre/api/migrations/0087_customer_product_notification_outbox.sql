-- Durable, idempotent outbox for published-product and meaningful stock-increase notices.
-- The outbox is separate from checkout and inventory reservation processing.
CREATE TABLE IF NOT EXISTS customer_product_notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('new_product','restock')),
  title varchar(140) NOT NULL CHECK (length(title) BETWEEN 1 AND 140),
  body varchar(2000) NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  action_url text NOT NULL DEFAULT '/store.html'
    CHECK (action_url LIKE '/%' AND action_url NOT LIKE '//%' AND length(action_url) <= 2048),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS customer_product_notification_outbox_due_idx
  ON customer_product_notification_outbox(status,next_attempt_at,created_at)
  WHERE status IN ('pending','processing');
CREATE INDEX IF NOT EXISTS customer_product_notification_outbox_product_created_idx
  ON customer_product_notification_outbox(product_id,event_type,created_at DESC);
