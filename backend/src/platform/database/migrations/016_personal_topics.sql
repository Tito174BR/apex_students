-- Assuntos pessoais do estudante (Fase 1 da importação, BR-PERSONAL-001 a 005): títulos que o
-- catálogo aprovado não tem e que o aluno quis estudar mesmo assim. Ficam em tabela própria,
-- fora de catalog.* (leitura pública) e de learning.topic_progress (única fonte do rank), então
-- não contam pontos por construção. Saem junto com a conta (ON DELETE CASCADE).

CREATE TABLE learning.personal_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  import_id uuid REFERENCES learning.content_imports(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  -- PENDING: pesquisa na web em andamento; READY: achou material; NO_RESULT: a busca não achou
  -- nada aproveitável; FAILED: a busca falhou; NONE: o aluno não pediu pesquisa.
  research text NOT NULL DEFAULT 'NONE'
    CHECK (research IN ('NONE', 'PENDING', 'READY', 'NO_RESULT', 'FAILED')),
  researched_at timestamptz,
  -- Trechos da web, cortados e limpos pelo Core; texto não verificado pela equipe.
  material text CHECK (material IS NULL OR char_length(material) <= 8000),
  sources jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array'),
  -- Sugestão da IA, validada pelo Core; só aconselha, nunca bloqueia (BR-PERSONAL-004).
  prerequisite_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(prerequisite_ids) <= 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, title)
);

CREATE INDEX personal_topics_user_idx ON learning.personal_topics (user_id, position, created_at);
-- Teto diário de pesquisas por conta (BR-PERSONAL-003).
CREATE INDEX personal_topics_researched_idx
  ON learning.personal_topics (user_id, researched_at) WHERE researched_at IS NOT NULL;

CREATE TRIGGER set_updated_at BEFORE UPDATE ON learning.personal_topics
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON learning.personal_topics TO app_runtime;

ALTER TABLE learning.personal_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.personal_topics FORCE ROW LEVEL SECURITY;

-- Só o dono. Nem a leitura de ADMIN passa por aqui: o painel vê só o agregado de lacunas.
CREATE POLICY personal_topics_owner ON learning.personal_topics
  USING (user_id = platform.current_user_id() OR platform.current_role() = 'SERVICE')
  WITH CHECK (user_id = platform.current_user_id() OR platform.current_role() = 'SERVICE');
