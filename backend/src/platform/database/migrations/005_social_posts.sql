CREATE TABLE social.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX social_posts_feed_idx ON social.posts (created_at DESC);

ALTER TABLE social.posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY social_posts_public_read ON social.posts
  FOR SELECT USING (true);
CREATE POLICY social_posts_owner_write ON social.posts
  FOR INSERT WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

GRANT SELECT ON social.posts TO app_runtime, app_worker, app_readonly;
GRANT INSERT ON social.posts TO app_runtime;
