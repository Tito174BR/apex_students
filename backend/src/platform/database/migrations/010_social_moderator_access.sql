CREATE POLICY social_posts_moderator_update ON social.posts
  FOR UPDATE USING (platform.is_privileged())
  WITH CHECK (platform.is_privileged());

CREATE POLICY social_post_reports_moderator_update ON social.post_reports
  FOR UPDATE USING (platform.is_privileged())
  WITH CHECK (platform.is_privileged());

GRANT UPDATE ON social.posts, social.post_reports TO app_runtime;
