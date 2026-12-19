-- Secure ARFTECH homepage promotional poster publishing.
-- Content is organisation-scoped; public delivery exposes only published, active posts.
CREATE TABLE IF NOT EXISTS promotional_posts (
  id uuid PRIMARY KEY,
  organisation_id uuid NOT NULL REFERENCES organisations(id),
  title varchar(160) NOT NULL,
  body text NOT NULL DEFAULT '',
  media_type text NOT NULL CHECK (media_type IN ('image','video','animation','text')),
  media_url text,
  destination_url text,
  button_label varchar(48),
  image_alt text NOT NULL DEFAULT '',
  media_fit text NOT NULL DEFAULT 'contain' CHECK (media_fit IN ('contain','cover')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','paused')),
  display_order integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) > 0),
  CHECK (
    (media_type = 'text' AND media_url IS NULL)
    OR (media_type <> 'text' AND media_url IS NOT NULL AND length(trim(media_url)) > 0)
  ),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS promotional_posts_public_order
  ON promotional_posts (organisation_id, display_order, created_at DESC)
  WHERE status = 'published';
CREATE INDEX IF NOT EXISTS promotional_posts_admin_order
  ON promotional_posts (organisation_id, status, display_order, updated_at DESC);
