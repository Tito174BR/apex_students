-- Token do link do convite do closed beta (BR-BETA-002/006): guarda só o hash sha256.
-- Com o portão ligado, o cadastro por senha exige o token do e-mail; convites antigos
-- (sem token) precisam ser removidos e refeitos para gerar um link novo.
ALTER TABLE identity.closed_beta_invites ADD COLUMN token_hash text UNIQUE;
