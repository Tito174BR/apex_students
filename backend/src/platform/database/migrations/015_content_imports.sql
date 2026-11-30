-- Importação de conteúdo pelo estudante, Fase 0 (BR-IMPORT-001 a 005). Guarda só os
-- títulos extraídos e o resultado da ligação ao catálogo, nunca o arquivo nem o texto
-- corrido. Sai junto com a conta (ON DELETE CASCADE em identity.users).

CREATE TABLE learning.content_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('md', 'docx', 'pdf')),
  status text NOT NULL DEFAULT 'RECEBIDA'
    CHECK (status IN ('RECEBIDA', 'LIDA', 'ANALISADA', 'FALHOU', 'APLICADA')),
  failure_reason text CHECK (failure_reason IS NULL OR char_length(failure_reason) <= 300),
  headings text[] NOT NULL DEFAULT '{}' CHECK (cardinality(headings) <= 200),
  matched jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(matched) = 'array'),
  unmatched text[] NOT NULL DEFAULT '{}' CHECK (cardinality(unmatched) <= 200),
  added_topics integer NOT NULL DEFAULT 0 CHECK (added_topics >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX content_imports_user_created_idx
  ON learning.content_imports (user_id, created_at DESC);
-- Relatório de lacunas do painel (BR-IMPORT-005): varre por período.
CREATE INDEX content_imports_created_idx
  ON learning.content_imports (created_at);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON learning.content_imports
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON learning.content_imports TO app_runtime;

ALTER TABLE learning.content_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.content_imports FORCE ROW LEVEL SECURITY;

CREATE POLICY content_imports_owner ON learning.content_imports
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
