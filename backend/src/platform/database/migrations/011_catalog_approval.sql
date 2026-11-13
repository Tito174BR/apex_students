ALTER TABLE catalog.onboarding_options
  ADD COLUMN approval_status text NOT NULL DEFAULT 'APPROVED'
    CHECK (approval_status IN ('DRAFT', 'APPROVED', 'ARCHIVED')),
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);

DROP POLICY onboarding_options_public_read ON catalog.onboarding_options;
CREATE POLICY onboarding_options_public_read ON catalog.onboarding_options
  FOR SELECT USING (active AND approval_status = 'APPROVED');

CREATE INDEX onboarding_options_approved_lookup_idx
  ON catalog.onboarding_options (kind, goal, level, label)
  WHERE active AND approval_status = 'APPROVED';
