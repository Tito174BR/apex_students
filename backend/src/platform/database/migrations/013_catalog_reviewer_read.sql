CREATE POLICY onboarding_options_reviewer_read
  ON catalog.onboarding_options
  FOR SELECT
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
