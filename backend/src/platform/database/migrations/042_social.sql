-- Camada social: perfil público, seguidores, publicações, comunidades, grupos,
-- mensagens e notificações. Regras de negócio ficam em core/social; aqui ficam
-- integridade e isolamento (RLS). Leitura de conteúdo social é liberada pra
-- usuários autenticados (a visibilidade fina é aplicada pelas regras do core
-- na consulta); escrita é sempre do dono — ou do admin, no caso de grupos.

CREATE SCHEMA IF NOT EXISTS social;

-- ---------------------------------------------------------------------------
-- Perfil público (projeção legível por outras pessoas)
-- ---------------------------------------------------------------------------
CREATE TABLE social.profiles (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  username text NOT NULL CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  discriminator text NOT NULL CHECK (discriminator ~ '^[0-9]{4}$'),
  headline text NOT NULL DEFAULT '' CHECK (char_length(headline) <= 80),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 300),
  links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(links) = 'array'),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
  cover_preset text NOT NULL DEFAULT 'theme' CHECK (cover_preset IN ('theme', 'night', 'paper', 'bold')),
  avatar_url text CHECK (avatar_url IS NULL OR avatar_url LIKE 'data:image/%'),
  cover_url text CHECK (cover_url IS NULL OR cover_url LIKE 'data:image/%'),
  goals jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(goals) = 'array'),
  rank_points integer NOT NULL DEFAULT 0 CHECK (rank_points >= 0),
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX profiles_handle_uq ON social.profiles (username, discriminator);
CREATE INDEX profiles_name_idx ON social.profiles (lower(name));

-- ---------------------------------------------------------------------------
-- Seguir
-- ---------------------------------------------------------------------------
CREATE TABLE social.follows (
  follower_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('ACCEPTED', 'PENDING')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee_idx ON social.follows (followee_id, status);

-- ---------------------------------------------------------------------------
-- Comunidades (catálogo inicial simples — ver BACKEND_PENDENCIAS §5)
-- ---------------------------------------------------------------------------
CREATE TABLE social.communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'bi-globe2',
  goals text[] NOT NULL DEFAULT '{}',
  rules text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE social.community_members (
  community_id uuid NOT NULL REFERENCES social.communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);
CREATE INDEX community_members_user_idx ON social.community_members (user_id);

-- ---------------------------------------------------------------------------
-- Grupos de estudo
-- ---------------------------------------------------------------------------
CREATE TABLE social.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 3 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  privacy text NOT NULL CHECK (privacy IN ('open', 'closed')),
  topic text NOT NULL DEFAULT '' CHECK (char_length(topic) <= 60),
  community_id uuid REFERENCES social.communities(id) ON DELETE SET NULL,
  invite_code text NOT NULL UNIQUE CHECK (char_length(invite_code) BETWEEN 4 AND 40),
  avatar_url text CHECK (avatar_url IS NULL OR avatar_url LIKE 'data:image/%'),
  cover_url text CHECK (cover_url IS NULL OR cover_url LIKE 'data:image/%'),
  created_by uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX groups_community_idx ON social.groups (community_id);

CREATE TABLE social.group_members (
  group_id uuid NOT NULL REFERENCES social.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON social.group_members (user_id);

CREATE TABLE social.group_requests (
  group_id uuid NOT NULL REFERENCES social.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Publicações
-- ---------------------------------------------------------------------------
CREATE TABLE social.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('duvida', 'material', 'discussao')),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  topic_id text CHECK (topic_id IS NULL OR char_length(topic_id) <= 120),
  topic_label text CHECK (topic_label IS NULL OR char_length(topic_label) <= 60),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers')),
  community_id uuid REFERENCES social.communities(id) ON DELETE CASCADE,
  group_id uuid REFERENCES social.groups(id) ON DELETE CASCADE,
  accepted_comment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (community_id IS NULL OR group_id IS NULL)
);
CREATE INDEX posts_created_idx ON social.posts (created_at DESC);
CREATE INDEX posts_author_idx ON social.posts (author_id, created_at DESC);
CREATE INDEX posts_group_idx ON social.posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX posts_community_idx ON social.posts (community_id, created_at DESC) WHERE community_id IS NOT NULL;
CREATE INDEX posts_tags_idx ON social.posts USING gin (tags);

CREATE TABLE social.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES social.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_post_idx ON social.comments (post_id, created_at);

ALTER TABLE social.posts ADD CONSTRAINT posts_accepted_comment_fk
  FOREIGN KEY (accepted_comment_id) REFERENCES social.comments(id) ON DELETE SET NULL;

CREATE TABLE social.post_useful (
  post_id uuid NOT NULL REFERENCES social.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE social.comment_useful (
  comment_id uuid NOT NULL REFERENCES social.comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE social.saved_posts (
  post_id uuid NOT NULL REFERENCES social.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE social.post_reports (
  post_id uuid NOT NULL REFERENCES social.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Mensagens
-- ---------------------------------------------------------------------------
CREATE TABLE social.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('direct', 'group')),
  -- Direta: par ordenado (user_a < user_b) pra existir uma só por dupla.
  user_a uuid REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  user_b uuid REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  group_id uuid UNIQUE REFERENCES social.groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'direct' AND user_a IS NOT NULL AND user_b IS NOT NULL AND user_a < user_b AND group_id IS NULL)
    OR (kind = 'group' AND group_id IS NOT NULL AND user_a IS NULL AND user_b IS NULL)
  )
);
CREATE UNIQUE INDEX conversations_direct_pair_uq ON social.conversations (user_a, user_b) WHERE kind = 'direct';

-- Estado de cada pessoa na conversa (lido até, silenciada, apagada até).
CREATE TABLE social.conversation_state (
  conversation_id uuid NOT NULL REFERENCES social.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT to_timestamp(0),
  muted boolean NOT NULL DEFAULT false,
  cleared_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE social.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES social.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation_idx ON social.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Notificações
-- ---------------------------------------------------------------------------
CREATE TABLE social.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  actor_id uuid REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'follow', 'follow_request', 'follow_accepted', 'comment', 'answer_accepted',
    'group_request', 'group_approved'
  )),
  post_id uuid REFERENCES social.posts(id) ON DELETE CASCADE,
  group_id uuid REFERENCES social.groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CHECK (actor_id IS NULL OR actor_id <> recipient_id)
);
CREATE INDEX notifications_recipient_idx ON social.notifications (recipient_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Funções de apoio às políticas (SECURITY DEFINER evita recursão de RLS)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION social.is_authenticated() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT platform.current_user_id() IS NOT NULL OR platform.is_privileged()
$$;

CREATE OR REPLACE FUNCTION social.is_group_member(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, social, platform AS $$
  SELECT EXISTS (
    SELECT 1 FROM social.group_members
    WHERE group_id = target AND user_id = platform.current_user_id()
  )
$$;

CREATE OR REPLACE FUNCTION social.is_group_admin(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, social, platform AS $$
  SELECT EXISTS (
    SELECT 1 FROM social.group_members
    WHERE group_id = target AND user_id = platform.current_user_id() AND role = 'admin'
  )
$$;

CREATE OR REPLACE FUNCTION social.can_access_conversation(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, social, platform AS $$
  SELECT EXISTS (
    SELECT 1 FROM social.conversations c
    WHERE c.id = target AND (
      (c.kind = 'direct' AND platform.current_user_id() IN (c.user_a, c.user_b))
      OR (c.kind = 'group' AND social.is_group_member(c.group_id))
    )
  )
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'follows', 'communities', 'community_members', 'groups',
    'group_members', 'group_requests', 'posts', 'comments', 'post_useful',
    'comment_useful', 'saved_posts', 'post_reports', 'conversations',
    'conversation_state', 'messages', 'notifications'
  ] LOOP
    EXECUTE format('ALTER TABLE social.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE social.%I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Perfis: todo autenticado lê; cada um escreve o seu.
CREATE POLICY profiles_read ON social.profiles FOR SELECT USING (social.is_authenticated());
CREATE POLICY profiles_write ON social.profiles FOR INSERT
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY profiles_update ON social.profiles FOR UPDATE
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

-- Seguir: leitura do grafo; quem segue cria/desfaz; quem é seguido aceita/remove.
CREATE POLICY follows_read ON social.follows FOR SELECT USING (social.is_authenticated());
CREATE POLICY follows_insert ON social.follows FOR INSERT
  WITH CHECK (follower_id = platform.current_user_id());
CREATE POLICY follows_update ON social.follows FOR UPDATE
  USING (followee_id = platform.current_user_id())
  WITH CHECK (followee_id = platform.current_user_id());
CREATE POLICY follows_delete ON social.follows FOR DELETE
  USING (platform.current_user_id() IN (follower_id, followee_id));

-- Comunidades: leitura; catálogo só por serviço. Participação: a própria.
CREATE POLICY communities_read ON social.communities FOR SELECT USING (social.is_authenticated());
CREATE POLICY communities_service ON social.communities FOR ALL
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY community_members_read ON social.community_members FOR SELECT USING (social.is_authenticated());
CREATE POLICY community_members_own ON social.community_members FOR INSERT
  WITH CHECK (user_id = platform.current_user_id());
CREATE POLICY community_members_leave ON social.community_members FOR DELETE
  USING (user_id = platform.current_user_id());

-- Grupos: leitura; criador cria; admin altera/exclui.
CREATE POLICY groups_read ON social.groups FOR SELECT USING (social.is_authenticated());
CREATE POLICY groups_insert ON social.groups FOR INSERT
  WITH CHECK (created_by = platform.current_user_id());
CREATE POLICY groups_admin_update ON social.groups FOR UPDATE
  USING (social.is_group_admin(id)) WITH CHECK (social.is_group_admin(id));
CREATE POLICY groups_admin_delete ON social.groups FOR DELETE USING (social.is_group_admin(id));

CREATE POLICY group_members_read ON social.group_members FOR SELECT USING (social.is_authenticated());
-- Entra a si mesmo (grupo aberto/convite — conferido pela regra) ou admin aprova.
CREATE POLICY group_members_insert ON social.group_members FOR INSERT
  WITH CHECK (
    user_id = platform.current_user_id()
    OR social.is_group_admin(group_id)
    OR EXISTS (SELECT 1 FROM social.groups g WHERE g.id = group_id AND g.created_by = platform.current_user_id())
  );
CREATE POLICY group_members_delete ON social.group_members FOR DELETE
  USING (user_id = platform.current_user_id() OR social.is_group_admin(group_id));

CREATE POLICY group_requests_read ON social.group_requests FOR SELECT
  USING (user_id = platform.current_user_id() OR social.is_group_admin(group_id));
CREATE POLICY group_requests_insert ON social.group_requests FOR INSERT
  WITH CHECK (user_id = platform.current_user_id());
CREATE POLICY group_requests_delete ON social.group_requests FOR DELETE
  USING (user_id = platform.current_user_id() OR social.is_group_admin(group_id));

-- Publicações: autenticado lê (post de grupo só membros); autor escreve.
CREATE POLICY posts_read ON social.posts FOR SELECT
  USING (social.is_authenticated() AND (group_id IS NULL OR social.is_group_member(group_id)));
CREATE POLICY posts_insert ON social.posts FOR INSERT
  WITH CHECK (
    author_id = platform.current_user_id()
    AND (group_id IS NULL OR social.is_group_member(group_id))
  );
CREATE POLICY posts_update ON social.posts FOR UPDATE
  USING (author_id = platform.current_user_id())
  WITH CHECK (author_id = platform.current_user_id());
CREATE POLICY posts_delete ON social.posts FOR DELETE
  USING (author_id = platform.current_user_id());

CREATE POLICY comments_read ON social.comments FOR SELECT USING (social.is_authenticated());
CREATE POLICY comments_insert ON social.comments FOR INSERT
  WITH CHECK (author_id = platform.current_user_id());
CREATE POLICY comments_delete ON social.comments FOR DELETE
  USING (author_id = platform.current_user_id());

CREATE POLICY post_useful_read ON social.post_useful FOR SELECT USING (social.is_authenticated());
CREATE POLICY post_useful_own ON social.post_useful FOR INSERT WITH CHECK (user_id = platform.current_user_id());
CREATE POLICY post_useful_remove ON social.post_useful FOR DELETE USING (user_id = platform.current_user_id());
CREATE POLICY comment_useful_read ON social.comment_useful FOR SELECT USING (social.is_authenticated());
CREATE POLICY comment_useful_own ON social.comment_useful FOR INSERT WITH CHECK (user_id = platform.current_user_id());
CREATE POLICY comment_useful_remove ON social.comment_useful FOR DELETE USING (user_id = platform.current_user_id());

CREATE POLICY saved_own ON social.saved_posts FOR ALL
  USING (user_id = platform.current_user_id()) WITH CHECK (user_id = platform.current_user_id());
CREATE POLICY reports_own ON social.post_reports FOR ALL
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id());

-- Mensagens: só quem participa (direta) ou é membro (grupo).
-- Avalia as colunas da própria linha (sem buscar a tabela de novo), pra o
-- INSERT … RETURNING de uma conversa recém-criada passar.
CREATE POLICY conversations_read ON social.conversations FOR SELECT
  USING (
    (kind = 'direct' AND platform.current_user_id() IN (user_a, user_b))
    OR (kind = 'group' AND social.is_group_member(group_id))
  );
CREATE POLICY conversations_insert ON social.conversations FOR INSERT
  WITH CHECK (
    (kind = 'direct' AND platform.current_user_id() IN (user_a, user_b))
    OR (kind = 'group' AND social.is_group_member(group_id))
  );
CREATE POLICY conversation_state_own ON social.conversation_state FOR ALL
  USING (user_id = platform.current_user_id())
  WITH CHECK (user_id = platform.current_user_id() AND social.can_access_conversation(conversation_id));
CREATE POLICY messages_read ON social.messages FOR SELECT
  USING (social.can_access_conversation(conversation_id));
CREATE POLICY messages_insert ON social.messages FOR INSERT
  WITH CHECK (sender_id = platform.current_user_id() AND social.can_access_conversation(conversation_id));

-- Notificações: o destinatário lê/marca/apaga; quem age cria pro outro.
CREATE POLICY notifications_read ON social.notifications FOR SELECT
  USING (recipient_id = platform.current_user_id());
CREATE POLICY notifications_update ON social.notifications FOR UPDATE
  USING (recipient_id = platform.current_user_id())
  WITH CHECK (recipient_id = platform.current_user_id());
CREATE POLICY notifications_delete ON social.notifications FOR DELETE
  USING (recipient_id = platform.current_user_id());
CREATE POLICY notifications_insert ON social.notifications FOR INSERT
  WITH CHECK (actor_id = platform.current_user_id());

GRANT USAGE ON SCHEMA social TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA social TO app_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA social TO app_runtime;

CREATE TRIGGER set_profiles_updated_at BEFORE UPDATE
ON social.profiles FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();
CREATE TRIGGER set_groups_updated_at BEFORE UPDATE
ON social.groups FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

-- Catálogo inicial de comunidades (provisório: criar/moderar comunidade ainda
-- não existe — ver BACKEND_PENDENCIAS §5).
INSERT INTO social.communities (slug, name, description, icon, goals, rules) VALUES
  ('enem', 'ENEM', 'Dúvidas, materiais e organização de estudos pro ENEM.', 'bi-mortarboard',
    ARRAY['enem', 'vestibular'],
    ARRAY['Explique o raciocínio, não só a resposta.', 'Cite a fonte de questões e materiais.', 'Sem divulgação de cursos pagos.']),
  ('redacao', 'Redação', 'Repertório, estrutura e correção colaborativa de redações.', 'bi-pencil-square',
    ARRAY['enem', 'vestibular', 'concurso'],
    ARRAY['Correção com respeito: aponte o critério, não a pessoa.', 'Não poste redações de outras pessoas sem permissão.']),
  ('tecnico-informatica', 'Técnico em Informática', 'Redes, programação, hardware e projetos do curso técnico.', 'bi-pc-display',
    ARRAY['tecnico'],
    ARRAY['Código em bloco e com a linguagem indicada.', 'Nada de pedir trabalho pronto.']),
  ('seguranca-do-trabalho', 'Segurança do Trabalho', 'NRs, EPIs, laudos e rotina do técnico em segurança.', 'bi-cone-striped',
    ARRAY['tecnico'],
    ARRAY['Cite a NR e o item quando falar de norma.']),
  ('concursos-ti', 'Concursos de TI', 'Editais, resumos e questões de bancas pra cargos de TI.', 'bi-hdd-network',
    ARRAY['concurso'],
    ARRAY['Questão de prova: informe banca e ano.', 'Sem material pirata.']);

COMMENT ON SCHEMA social IS 'Camada social: perfil público, grafo de seguidores, publicações, grupos, mensagens e notificações.';
