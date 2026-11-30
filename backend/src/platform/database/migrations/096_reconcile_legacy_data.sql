-- Copia os dados da primeira versão para o formato atual, sem apagar nada:
-- * identity.users.plan_code (003) -> identity.users.plan (041);
-- * social_legacy (039) -> social (042): perfis, grupos, membros, publicações
--   e denúncias abertas.
-- O que não cabe nas restrições novas (usuário sem perfil de estudante, post
-- oculto/excluído, post de grupo não migrado, denúncia já tratada) continua só
-- em social_legacy. Reexecutável: cada INSERT ignora o que já existe.

UPDATE identity.users
SET plan = lower(plan_code::text)
WHERE plan = 'free' AND plan_code IS NOT NULL AND plan_code::text <> 'FREE';

-- As políticas sociais só aceitam escrita do próprio usuário; o dono das tabelas
-- desliga o FORCE só dentro desta transação.
ALTER TABLE identity.student_profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.groups NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.group_members NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.posts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.post_reports NO FORCE ROW LEVEL SECURITY;

-- Handle novo: username antigo (até 30) cortado em 20; o discriminador separa
-- os que ficarem iguais após o corte.
WITH pending AS (
  SELECT lp.user_id, left(lp.username, 20) AS handle
  FROM social_legacy.profiles lp
  JOIN identity.student_profiles sp ON sp.user_id = lp.user_id
  WHERE sp.username IS NULL
), numbered AS (
  SELECT p.user_id, p.handle,
    COALESCE((
      SELECT max(s.discriminator::int) FROM identity.student_profiles s WHERE s.username = p.handle
    ), 0) + row_number() OVER (PARTITION BY p.handle ORDER BY p.user_id) AS n
  FROM pending p
)
UPDATE identity.student_profiles sp
SET username = n.handle, discriminator = lpad(n.n::text, 4, '0')
FROM numbered n
WHERE sp.user_id = n.user_id AND n.n <= 9999;

INSERT INTO social.profiles (user_id, name, username, discriminator, bio, visibility, created_at, updated_at)
SELECT lp.user_id,
  left(trim(sp.display_name), 120),
  sp.username,
  sp.discriminator,
  left(lp.bio, 300),
  lower(lp.visibility::text),
  lp.created_at,
  lp.updated_at
FROM social_legacy.profiles lp
JOIN identity.student_profiles sp ON sp.user_id = lp.user_id
WHERE sp.username IS NOT NULL
ON CONFLICT DO NOTHING;

-- Código de convite aleatório: o slug antigo era público e abriria grupos fechados.
INSERT INTO social.groups (id, name, description, privacy, invite_code, created_by, created_at, updated_at)
SELECT g.id,
  rtrim(left(CASE WHEN char_length(trim(g.name)) >= 3 THEN trim(g.name) ELSE g.slug END, 60)),
  left(g.description, 300),
  CASE g.visibility::text WHEN 'PRIVATE' THEN 'closed' ELSE 'open' END,
  replace(gen_random_uuid()::text, '-', ''),
  g.owner_id,
  g.created_at,
  g.created_at
FROM social_legacy.groups g
WHERE EXISTS (SELECT 1 FROM social.profiles p WHERE p.user_id = g.owner_id)
ON CONFLICT DO NOTHING;

INSERT INTO social.group_members (group_id, user_id, role, joined_at)
SELECT m.group_id, m.user_id,
  CASE WHEN m.role::text = 'OWNER' OR m.user_id = g.created_by THEN 'admin' ELSE 'member' END,
  m.joined_at
FROM social_legacy.group_members m
JOIN social.groups g ON g.id = m.group_id
JOIN social.profiles p ON p.user_id = m.user_id
ON CONFLICT DO NOTHING;

-- Quem criou o grupo administra, mesmo sem linha de membro na versão antiga.
INSERT INTO social.group_members (group_id, user_id, role, joined_at)
SELECT g.id, g.created_by, 'admin', g.created_at
FROM social.groups g
JOIN social_legacy.groups lg ON lg.id = g.id
ON CONFLICT DO NOTHING;

-- Post de grupo que não migrou fica de fora, para não virar público.
INSERT INTO social.posts (id, author_id, kind, body, visibility, group_id, created_at)
SELECT lp.id, lp.user_id, 'discussao', lp.body, 'public', lp.group_id, lp.created_at
FROM social_legacy.posts lp
WHERE lp.status = 'PUBLISHED'
  AND char_length(trim(lp.body)) >= 1
  AND EXISTS (SELECT 1 FROM social.profiles p WHERE p.user_id = lp.user_id)
  AND (lp.group_id IS NULL OR EXISTS (SELECT 1 FROM social.groups g WHERE g.id = lp.group_id))
ON CONFLICT DO NOTHING;

INSERT INTO social.post_reports (post_id, user_id, reason, created_at)
SELECT DISTINCT ON (r.post_id, r.reporter_id) r.post_id, r.reporter_id, left(r.reason, 300), r.created_at
FROM social_legacy.post_reports r
JOIN social.posts p ON p.id = r.post_id
JOIN social.profiles pr ON pr.user_id = r.reporter_id
WHERE r.status = 'OPEN'
ORDER BY r.post_id, r.reporter_id, r.created_at
ON CONFLICT DO NOTHING;

ALTER TABLE identity.student_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE social.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE social.groups FORCE ROW LEVEL SECURITY;
ALTER TABLE social.group_members FORCE ROW LEVEL SECURITY;
ALTER TABLE social.posts FORCE ROW LEVEL SECURITY;
ALTER TABLE social.post_reports FORCE ROW LEVEL SECURITY;
