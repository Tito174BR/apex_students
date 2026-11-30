-- Duas abas renovando a sessão ao mesmo tempo mandam o mesmo cookie. A primeira troca
-- o token; a segunda, com o token antigo, era recusada e a pessoa saía da conta. Guardar
-- o hash anterior por alguns segundos deixa a segunda passar sem trocar o token de novo.
ALTER TABLE identity.auth_sessions
  ADD COLUMN previous_refresh_token_hash text,
  ADD COLUMN rotated_at timestamptz;

CREATE INDEX auth_sessions_previous_refresh_hash_idx
  ON identity.auth_sessions (previous_refresh_token_hash)
  WHERE previous_refresh_token_hash IS NOT NULL;
