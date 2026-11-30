-- Persistent account authentication, external identities and auditable consent.

ALTER TABLE identity.users DROP CONSTRAINT users_password_for_active;
ALTER TABLE identity.users ADD CONSTRAINT users_password_hash_format
  CHECK (password_hash IS NULL OR password_hash LIKE '$argon2id$%');

ALTER TABLE identity.student_profiles
  ADD COLUMN username text,
  ADD COLUMN discriminator text,
  ADD COLUMN avatar_url text,
  ADD COLUMN cover_url text,
  ADD CONSTRAINT student_profiles_social_identity_complete
    CHECK ((username IS NULL) = (discriminator IS NULL)),
  ADD CONSTRAINT student_profiles_username_format
    CHECK (username IS NULL OR username ~ '^[a-z0-9_]{3,20}$'),
  ADD CONSTRAINT student_profiles_discriminator_format
    CHECK (discriminator IS NULL OR discriminator ~ '^[0-9]{4}$');

CREATE UNIQUE INDEX student_profiles_username_tag_uq
  ON identity.student_profiles (username, discriminator)
  WHERE username IS NOT NULL AND discriminator IS NOT NULL;

CREATE TABLE identity.external_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('GOOGLE')),
  provider_subject text NOT NULL CHECK (char_length(provider_subject) BETWEEN 1 AND 255),
  provider_email text NOT NULL CHECK (provider_email = lower(trim(provider_email))),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_subject),
  UNIQUE (user_id, provider)
);
CREATE INDEX external_identities_user_idx ON identity.external_identities (user_id);

CREATE TABLE identity.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  document text NOT NULL CHECK (document IN ('TERMS', 'PRIVACY')),
  version text NOT NULL CHECK (char_length(trim(version)) BETWEEN 1 AND 100),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip_address inet,
  user_agent text,
  UNIQUE (user_id, document, version)
);
CREATE INDEX consents_user_accepted_idx ON identity.consents (user_id, accepted_at DESC);

CREATE TABLE identity.email_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_verification_expiry CHECK (expires_at > created_at)
);
CREATE INDEX email_verification_user_active_idx
  ON identity.email_verification_tokens (user_id, expires_at DESC)
  WHERE used_at IS NULL;

ALTER TABLE identity.external_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.external_identities FORCE ROW LEVEL SECURITY;
ALTER TABLE identity.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.consents FORCE ROW LEVEL SECURITY;
ALTER TABLE identity.email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.email_verification_tokens FORCE ROW LEVEL SECURITY;

CREATE POLICY external_identities_owner ON identity.external_identities
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY consents_owner ON identity.consents
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY email_verification_owner ON identity.email_verification_tokens
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

GRANT SELECT, INSERT, UPDATE, DELETE
  ON identity.external_identities, identity.consents, identity.email_verification_tokens
  TO app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA identity TO app_runtime;

CREATE TRIGGER set_external_identities_updated_at BEFORE UPDATE
ON identity.external_identities FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

COMMENT ON TABLE identity.external_identities IS 'Verified external identities; matching email alone never links an existing account.';
COMMENT ON TABLE identity.consents IS 'Versioned, auditable acceptance of legal documents.';
COMMENT ON TABLE identity.email_verification_tokens IS 'Hashed single-use tokens; raw values never persist.';
