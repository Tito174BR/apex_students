-- BR-AUTH-010: recuperação de senha por link de uso único (hash do token, nunca o valor cru).
CREATE TABLE identity.password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT password_reset_expiry CHECK (expires_at > created_at)
);
CREATE INDEX password_reset_user_active_idx
  ON identity.password_reset_tokens (user_id, expires_at DESC)
  WHERE used_at IS NULL;

ALTER TABLE identity.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.password_reset_tokens FORCE ROW LEVEL SECURITY;
-- Só o serviço (fluxo sem sessão) lê e escreve; a conta nunca enxerga os tokens.
CREATE POLICY password_reset_service ON identity.password_reset_tokens
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

GRANT SELECT, INSERT, UPDATE, DELETE ON identity.password_reset_tokens TO app_runtime;

COMMENT ON TABLE identity.password_reset_tokens IS 'Hashed single-use password reset tokens; raw values never persist.';
