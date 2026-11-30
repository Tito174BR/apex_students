-- Contas da primeira versão guardam a senha em scrypt (scrypt$sal$hash), e a 040
-- só aceita argon2id. Aqui esses hashes saem do caminho; a 097 os devolve e o
-- login verifica os dois formatos. Nenhuma senha se perde.
ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS legacy_password_hash text;

DO $migration$
BEGIN
  -- Só antes da 040: depois dela esta restrição não existe e não há hash scrypt.
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_password_for_active'
      AND conrelid = 'identity.users'::regclass
  ) THEN
    ALTER TABLE identity.users DROP CONSTRAINT users_password_for_active;
    UPDATE identity.users
    SET legacy_password_hash = password_hash, password_hash = NULL
    WHERE password_hash LIKE 'scrypt$%';
    -- A 040 remove esta restrição pelo nome.
    ALTER TABLE identity.users ADD CONSTRAINT users_password_for_active
      CHECK (status <> 'ACTIVE' OR password_hash IS NOT NULL) NOT VALID;
  END IF;
END
$migration$;
