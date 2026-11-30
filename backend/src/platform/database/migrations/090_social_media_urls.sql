-- Foto e capa do perfil e do grupo passaram a ir para o object storage: o banco guarda a rota
-- opaca /api/v1/social/media/<arquivo>, não mais o data URL. As CHECK da 004 só aceitavam
-- 'data:image/%', então toda troca de foto ou capa falhava (profiles_avatar_url_check).
-- Aditivo: continua aceitando os data URLs antigos.
ALTER TABLE social.profiles
  DROP CONSTRAINT IF EXISTS profiles_avatar_url_check,
  DROP CONSTRAINT IF EXISTS profiles_cover_url_check;
ALTER TABLE social.profiles
  ADD CONSTRAINT profiles_avatar_url_check CHECK (
    avatar_url IS NULL OR avatar_url LIKE 'data:image/%' OR avatar_url LIKE '/api/v1/social/media/%'),
  ADD CONSTRAINT profiles_cover_url_check CHECK (
    cover_url IS NULL OR cover_url LIKE 'data:image/%' OR cover_url LIKE '/api/v1/social/media/%');

ALTER TABLE social.groups
  DROP CONSTRAINT IF EXISTS groups_avatar_url_check,
  DROP CONSTRAINT IF EXISTS groups_cover_url_check;
ALTER TABLE social.groups
  ADD CONSTRAINT groups_avatar_url_check CHECK (
    avatar_url IS NULL OR avatar_url LIKE 'data:image/%' OR avatar_url LIKE '/api/v1/social/media/%'),
  ADD CONSTRAINT groups_cover_url_check CHECK (
    cover_url IS NULL OR cover_url LIKE 'data:image/%' OR cover_url LIKE '/api/v1/social/media/%');
