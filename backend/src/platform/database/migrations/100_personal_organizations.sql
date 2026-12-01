-- Contas que não passaram pelo cadastro atual (as da primeira versão) ficaram sem a
-- organização pessoal que o cadastro cria, e o Agent pedia "Crie ou selecione uma
-- organização". Cada conta ativa sem nenhuma organização ativa ganha a sua, no mesmo
-- formato do cadastro: nome "<nome> — pessoal", slug personal-<id> e a conta como OWNER.
-- Reexecutável: só toca quem continua sem organização.

CREATE TEMP TABLE pending_personal ON COMMIT DROP AS
SELECT u.id AS user_id,
       coalesce(
         nullif(left(regexp_replace(btrim(sp.display_name), '\s+', ' ', 'g'), 100), ''),
         'Estudante'
       ) || ' — pessoal' AS name
  FROM identity.users u
  LEFT JOIN identity.student_profiles sp ON sp.user_id = u.id
 WHERE u.deleted_at IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM identity.organization_members m
       JOIN identity.organizations o ON o.id = m.organization_id AND o.deleted_at IS NULL
      WHERE m.user_id = u.id AND m.status = 'ACTIVE'
   );

INSERT INTO identity.organizations (name, slug, created_by)
SELECT p.name, 'personal-' || p.user_id::text, p.user_id
  FROM pending_personal p
 WHERE NOT EXISTS (
   SELECT 1 FROM identity.organizations o
    WHERE o.slug = 'personal-' || p.user_id::text AND o.deleted_at IS NULL
 );

INSERT INTO identity.organization_members (organization_id, user_id, role)
SELECT o.id, p.user_id, 'OWNER'
  FROM pending_personal p
  JOIN identity.organizations o
    ON o.slug = 'personal-' || p.user_id::text AND o.deleted_at IS NULL
ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'ACTIVE', role = 'OWNER';
