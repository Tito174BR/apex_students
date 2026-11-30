-- Devolve os hashes scrypt que a 039a tirou do caminho da 040. Quem tem conta da
-- primeira versão continua entrando com a mesma senha; senhas novas são argon2id.
ALTER TABLE identity.users DROP CONSTRAINT users_password_hash_format;
ALTER TABLE identity.users ADD CONSTRAINT users_password_hash_format
  CHECK (
    password_hash IS NULL
    OR password_hash LIKE '$argon2id$%'
    OR password_hash LIKE 'scrypt$%'
  );

UPDATE identity.users
SET password_hash = legacy_password_hash
WHERE legacy_password_hash IS NOT NULL AND password_hash IS NULL;

ALTER TABLE identity.users DROP COLUMN legacy_password_hash;
