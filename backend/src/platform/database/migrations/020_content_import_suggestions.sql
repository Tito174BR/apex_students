-- "Sugerir ao catálogo" (Fase 3, BR-IMPORT-006): o aluno consente em mostrar à equipe a lista
-- de títulos de uma importação. Só marca a importação (o consentimento e quando foi dado); não
-- copia nada para content.* e sai junto com a conta, como o resto da importação. Retirar a
-- sugestão volta para NULL.

ALTER TABLE learning.content_imports ADD COLUMN suggested_at timestamptz;

CREATE INDEX content_imports_suggested_idx
  ON learning.content_imports (suggested_at) WHERE suggested_at IS NOT NULL;
