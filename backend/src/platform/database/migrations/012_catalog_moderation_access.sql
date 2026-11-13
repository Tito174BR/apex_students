CREATE POLICY onboarding_options_reviewer_write
  ON catalog.onboarding_options
  FOR UPDATE
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

GRANT UPDATE ON catalog.onboarding_options TO app_runtime, app_worker;
