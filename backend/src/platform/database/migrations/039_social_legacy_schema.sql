-- A camada social passa a ter o formato de 042_social (perfil com nome e
-- discriminador, comunidades, conversas). As tabelas da primeira versão
-- (003, 005, 008–010) mudam para o schema social_legacy, com índices, políticas
-- e dados intactos, para liberar os nomes. 096_reconcile_legacy_data copia os
-- dados para as tabelas novas; nada aqui apaga linha.
-- Reexecutável: só move o que ainda está em social com o formato antigo
-- (profiles sem a coluna discriminator). Rollback: SET SCHEMA social de volta,
-- antes de 042 rodar.
CREATE SCHEMA IF NOT EXISTS social_legacy;

DO $$
DECLARE
  legacy text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'social' AND table_name = 'profiles'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'social' AND table_name = 'profiles' AND column_name = 'discriminator'
  ) THEN
    FOREACH legacy IN ARRAY ARRAY['post_reports', 'group_members', 'posts', 'groups', 'profiles'] LOOP
      IF to_regclass('social.' || legacy) IS NOT NULL THEN
        EXECUTE format('ALTER TABLE social.%I SET SCHEMA social_legacy', legacy);
      END IF;
    END LOOP;
  END IF;
END $$;

-- Leitura operacional apenas; a aplicação não usa mais estas tabelas.
REVOKE ALL ON ALL TABLES IN SCHEMA social_legacy FROM app_runtime, app_worker;
GRANT USAGE ON SCHEMA social_legacy TO app_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA social_legacy TO app_readonly;
