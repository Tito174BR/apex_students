-- Recomendações por assunto do catálogo (BR-RECO-001): links de vídeo, Instagram, livro gratuito e
-- página achados por busca automática na web. Entram PENDING; só APPROVED aparece para o aluno, e
-- quem aprova é a equipe pelo painel (auditado). Tabelas novas e aditivas.
CREATE TABLE learning.topic_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES catalog.topics(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('VIDEO', 'INSTAGRAM', 'BOOK', 'PAGE')),
  url text NOT NULL CHECK (char_length(url) <= 2000 AND url LIKE 'https://%'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  found_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  UNIQUE (topic_id, url)
);
CREATE INDEX topic_recommendations_status_idx
  ON learning.topic_recommendations (status, found_at);

-- Quando cada assunto foi pesquisado por último (uma busca a cada 30 dias, em Core).
CREATE TABLE learning.topic_recommendation_searches (
  topic_id uuid PRIMARY KEY REFERENCES catalog.topics(id) ON DELETE CASCADE,
  searched_at timestamptz NOT NULL
);

GRANT SELECT, INSERT, UPDATE ON learning.topic_recommendations TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON learning.topic_recommendation_searches TO app_runtime;

ALTER TABLE learning.topic_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.topic_recommendations FORCE ROW LEVEL SECURITY;
-- Aluno só lê o aprovado; ADMIN revê tudo; a busca (SERVICE) grava pendentes.
CREATE POLICY topic_recommendations_read ON learning.topic_recommendations
  FOR SELECT USING (
    status = 'APPROVED' OR platform.current_role() IN ('ADMIN', 'SERVICE')
  );
CREATE POLICY topic_recommendations_insert ON learning.topic_recommendations
  FOR INSERT WITH CHECK (platform.current_role() = 'SERVICE' AND status = 'PENDING');
CREATE POLICY topic_recommendations_review ON learning.topic_recommendations
  FOR UPDATE USING (platform.current_role() = 'ADMIN')
  WITH CHECK (platform.current_role() = 'ADMIN');

ALTER TABLE learning.topic_recommendation_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.topic_recommendation_searches FORCE ROW LEVEL SECURITY;
CREATE POLICY topic_recommendation_searches_service ON learning.topic_recommendation_searches
  USING (platform.current_role() = 'SERVICE') WITH CHECK (platform.current_role() = 'SERVICE');

-- A auditoria ganha o alvo RECOMMENDATION (lista completa, como a 059).
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'EMAIL', 'PAYMENTS', 'TERMS', 'RECOMMENDATION'
  ));
