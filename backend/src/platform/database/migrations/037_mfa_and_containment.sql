-- ADR-013 / BR-AUTH-011..015: segundo fator (passkey, app autenticador, código por e-mail e códigos de
-- recuperação), bloqueio por tentativas e sessões marcadas como verificadas pelo segundo fator.
-- Tudo aditivo: tabelas novas e uma coluna anulável em auth_sessions (imagem antiga ignora).

-- Fatores fortes da conta. O segredo TOTP fica cifrado (AES-256-GCM, chave fora do banco);
-- da passkey guarda-se só a chave pública.
CREATE TABLE identity.mfa_factors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('PASSKEY', 'TOTP')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  totp_secret_enc text,
  totp_last_step bigint,
  credential_id text,
  public_key text,
  sign_count bigint,
  rp_id text,
  transports text[],
  -- TOTP só vale depois do primeiro código certo; passkey nasce confirmada.
  confirmed_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mfa_factors_shape CHECK (
    (kind = 'TOTP' AND totp_secret_enc IS NOT NULL AND credential_id IS NULL)
    OR (kind = 'PASSKEY' AND credential_id IS NOT NULL AND public_key IS NOT NULL
        AND rp_id IS NOT NULL AND sign_count IS NOT NULL AND totp_secret_enc IS NULL)
  )
);
CREATE UNIQUE INDEX mfa_factors_credential_uq ON identity.mfa_factors (credential_id)
  WHERE credential_id IS NOT NULL;
-- Um app autenticador por conta (confirmado ou pendente).
CREATE UNIQUE INDEX mfa_factors_one_totp_uq ON identity.mfa_factors (user_id) WHERE kind = 'TOTP';
CREATE INDEX mfa_factors_user_idx ON identity.mfa_factors (user_id);

-- Códigos de recuperação de uso único (só o hash SHA-256).
CREATE TABLE identity.mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL CHECK (char_length(code_hash) = 64),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, code_hash)
);

-- Desafio curto entre a senha e o segundo fator (LOGIN) ou entre as duas etapas do cadastro de
-- passkey (PASSKEY_ENROLL). O token cru vai só para o cliente; aqui fica o hash.
CREATE TABLE identity.mfa_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('LOGIN', 'PASSKEY_ENROLL')),
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  webauthn_challenge text,
  email_code_hash text CHECK (email_code_hash IS NULL OR char_length(email_code_hash) = 64),
  email_code_sent_at timestamptz,
  email_codes_sent smallint NOT NULL DEFAULT 0,
  attempts smallint NOT NULL DEFAULT 0,
  ip_address inet,
  user_agent text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mfa_challenges_expiry CHECK (expires_at > created_at)
);
CREATE INDEX mfa_challenges_user_idx ON identity.mfa_challenges (user_id, created_at DESC);

-- Bloqueio por tentativas (fora de identity.users para não encher a auditoria a cada senha errada).
CREATE TABLE identity.auth_lockouts (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  failures smallint NOT NULL DEFAULT 0 CHECK (failures >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Sessão aberta depois do segundo fator. NULL = sessão antiga ou sem MFA.
ALTER TABLE identity.auth_sessions ADD COLUMN mfa_verified_at timestamptz;

GRANT SELECT, INSERT, UPDATE, DELETE ON identity.mfa_factors TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.mfa_recovery_codes TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.mfa_challenges TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.auth_lockouts TO app_runtime;

ALTER TABLE identity.mfa_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.mfa_factors FORCE ROW LEVEL SECURITY;
CREATE POLICY mfa_factors_owner ON identity.mfa_factors
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

ALTER TABLE identity.mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.mfa_recovery_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY mfa_recovery_codes_owner ON identity.mfa_recovery_codes
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

-- Desafios e bloqueios correm antes de existir sessão: só o serviço.
ALTER TABLE identity.mfa_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.mfa_challenges FORCE ROW LEVEL SECURITY;
CREATE POLICY mfa_challenges_service ON identity.mfa_challenges
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

ALTER TABLE identity.auth_lockouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.auth_lockouts FORCE ROW LEVEL SECURITY;
CREATE POLICY auth_lockouts_service ON identity.auth_lockouts
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

COMMENT ON TABLE identity.mfa_factors IS 'Second factors: passkey public keys and encrypted TOTP secrets.';
COMMENT ON TABLE identity.mfa_recovery_codes IS 'Hashed single-use MFA recovery codes.';
COMMENT ON TABLE identity.mfa_challenges IS 'Short-lived hashed MFA login/enrollment challenges.';
COMMENT ON TABLE identity.auth_lockouts IS 'Failed authentication counters and temporary lockouts.';
