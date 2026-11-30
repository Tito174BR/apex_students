-- Teto global mensal de pesquisas na web (BR-PERSONAL-003): uma linha por mês civil de São Paulo
-- com quantas pesquisas todas as contas juntas já gastaram. É só um contador, sem dado pessoal,
-- por isso fica fora do RLS por dono. O app o incrementa na mesma transação que cria os assuntos,
-- com um UPSERT condicionado ao teto: duas contas pedindo ao mesmo tempo não passam dele.

CREATE TABLE learning.research_budget (
  month date PRIMARY KEY,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0)
);

GRANT SELECT, INSERT, UPDATE ON learning.research_budget TO app_runtime;
