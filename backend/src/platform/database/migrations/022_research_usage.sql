-- Registro das pesquisas na web (BR-PERSONAL-003): uma linha por assunto pesquisado. Só de
-- inclusão, para o teto não voltar quando o aluno apaga o assunto (antes a contagem olhava as
-- linhas de learning.personal_topics, e apagar devolvia a cota). Cada linha custa créditos do
-- Firecrawl, então a contagem tem de sobreviver a qualquer exclusão do aluno. Sai com a conta.

CREATE TABLE learning.research_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX research_usage_user_idx ON learning.research_usage (user_id, created_at);

-- Quem já pesquisou antes desta migração mantém a conta do dia.
INSERT INTO learning.research_usage (user_id, created_at)
SELECT user_id, researched_at FROM learning.personal_topics WHERE researched_at IS NOT NULL;

-- A contagem passou para a tabela nova; o índice parcial antigo não é mais usado.
DROP INDEX learning.personal_topics_researched_idx;

-- Sem UPDATE nem DELETE para o app: só o ON DELETE CASCADE da conta apaga.
GRANT SELECT, INSERT ON learning.research_usage TO app_runtime;
GRANT USAGE ON SEQUENCE learning.research_usage_id_seq TO app_runtime;

ALTER TABLE learning.research_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.research_usage FORCE ROW LEVEL SECURITY;

CREATE POLICY research_usage_owner ON learning.research_usage
  USING (user_id = platform.current_user_id() OR platform.current_role() = 'SERVICE')
  WITH CHECK (user_id = platform.current_user_id() OR platform.current_role() = 'SERVICE');
