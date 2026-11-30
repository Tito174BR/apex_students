-- Selo "Fundador" no perfil: só a equipe fundadora, definido no banco (nunca pelo cliente).
-- Aditivo: coluna com padrão falso; imagem antiga ignora.
ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS founder boolean NOT NULL DEFAULT false;
