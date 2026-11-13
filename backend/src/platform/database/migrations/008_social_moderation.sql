ALTER TABLE social.posts
  ADD COLUMN status text NOT NULL DEFAULT 'PUBLISHED'
  CHECK (status IN ('PUBLISHED', 'HIDDEN', 'DELETED'));

CREATE INDEX social_posts_status_feed_idx
  ON social.posts (status, created_at DESC);

DROP POLICY social_posts_public_read ON social.posts;
CREATE POLICY social_posts_public_read ON social.posts
  FOR SELECT USING (
    status = 'PUBLISHED'
    OR user_id = platform.current_user_id()
    OR platform.is_privileged()
  );

CREATE POLICY social_posts_owner_delete ON social.posts
  FOR DELETE USING (user_id = platform.current_user_id() OR platform.is_privileged());

CREATE TABLE social.post_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES social.posts(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 280),
  status text NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'REVIEWED', 'DISMISSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, reporter_id)
);

ALTER TABLE social.post_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY social_post_reports_owner_write ON social.post_reports
  FOR INSERT WITH CHECK (reporter_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY social_post_reports_service_read ON social.post_reports
  FOR SELECT USING (platform.is_privileged());

GRANT DELETE ON social.posts TO app_runtime;
GRANT SELECT, INSERT ON social.post_reports TO app_runtime, app_worker;
