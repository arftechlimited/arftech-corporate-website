-- Route promotional posts to the homepage or Store without mixing destinations.
-- Existing posts remain homepage posts to preserve the current public experience.
ALTER TABLE promotional_posts
  ADD COLUMN IF NOT EXISTS destination_scope text NOT NULL DEFAULT 'homepage'
  CHECK (destination_scope IN ('homepage','store'));
CREATE INDEX IF NOT EXISTS promotional_posts_public_destination_order
  ON promotional_posts (destination_scope, display_order, created_at DESC)
  WHERE status = 'published';
