CREATE TABLE catalog.onboarding_options (
  kind text NOT NULL CHECK (kind IN ('EXAM_TARGET', 'COURSE', 'CONCURSO_GRADE')),
  code text NOT NULL,
  label text NOT NULL,
  group_name text,
  goal text,
  level text CHECK (level IS NULL OR level IN ('tecnico', 'superior')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, code)
);

CREATE INDEX onboarding_options_lookup_idx
  ON catalog.onboarding_options (kind, goal, level, active, label);

INSERT INTO catalog.onboarding_options (kind, code, label, group_name, goal, level)
VALUES
  ('EXAM_TARGET', 'fuvest', 'FUVEST (USP)', NULL, 'vestibular', NULL),
  ('EXAM_TARGET', 'comvest', 'COMVEST (Unicamp)', NULL, 'vestibular', NULL),
  ('EXAM_TARGET', 'vunesp', 'VUNESP (Unesp)', NULL, 'vestibular', NULL),
  ('EXAM_TARGET', 'receita-federal', 'Receita Federal', 'Federal', 'concurso', NULL),
  ('EXAM_TARGET', 'inss', 'INSS', 'Federal', 'concurso', NULL),
  ('EXAM_TARGET', 'policia-federal', 'Polícia Federal', 'Federal', 'concurso', NULL),
  ('EXAM_TARGET', 'processo-pos', 'Processo seletivo de pós-graduação', NULL, 'faculdade-pos', NULL),
  ('EXAM_TARGET', 'mestrado-academico', 'Mestrado acadêmico', NULL, 'faculdade-pos', NULL),
  ('EXAM_TARGET', 'etec', 'ETEC', 'Técnico', 'tecnico', NULL),
  ('EXAM_TARGET', 'senai', 'SENAI', 'Técnico', 'tecnico', NULL),
  ('COURSE', 'engenharia-computacao', 'Engenharia da Computação', 'Exatas', NULL, 'superior'),
  ('COURSE', 'ciencia-da-computacao', 'Ciência da Computação', 'Exatas', NULL, 'superior'),
  ('COURSE', 'medicina', 'Medicina', 'Biológicas', NULL, 'superior'),
  ('COURSE', 'direito', 'Direito', 'Humanas', NULL, 'superior'),
  ('COURSE', 'tecnico-informatica', 'Técnico em Informática', 'Técnico', NULL, 'tecnico'),
  ('COURSE', 'tecnico-administracao', 'Técnico em Administração', 'Técnico', NULL, 'tecnico'),
  ('CONCURSO_GRADE', 'rf-auditor', 'Receita Federal — Auditor Fiscal', 'Federal', NULL, NULL),
  ('CONCURSO_GRADE', 'inss-tecnico', 'INSS — Técnico do Seguro Social', 'Federal', NULL, NULL),
  ('CONCURSO_GRADE', 'pf-agente', 'Polícia Federal — Agente', 'Federal', NULL, NULL)
ON CONFLICT (kind, code) DO UPDATE SET
  label = EXCLUDED.label,
  group_name = EXCLUDED.group_name,
  goal = EXCLUDED.goal,
  level = EXCLUDED.level,
  active = true,
  updated_at = now();

INSERT INTO catalog.subjects (code, name)
VALUES
  ('LINGUAGENS', 'Linguagens e Códigos'),
  ('MATEMATICA', 'Matemática'),
  ('CIENCIAS_HUMANAS', 'Ciências Humanas'),
  ('CIENCIAS_NATUREZA', 'Ciências da Natureza'),
  ('REDACAO', 'Redação')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, active = true, updated_at = now();

INSERT INTO catalog.topics (subject_id, code, name)
SELECT s.id, seed.code, seed.name
FROM catalog.subjects s
JOIN (VALUES
  ('LINGUAGENS', 'INTERPRETACAO_TEXTO', 'Interpretação de texto'),
  ('LINGUAGENS', 'GENEROS_TEXTUAIS', 'Gêneros textuais'),
  ('MATEMATICA', 'PORCENTAGEM', 'Porcentagem'),
  ('MATEMATICA', 'FUNCOES', 'Funções'),
  ('CIENCIAS_HUMANAS', 'HISTORIA_BRASIL', 'História do Brasil'),
  ('CIENCIAS_HUMANAS', 'GEOPOLITICA', 'Geopolítica e atualidades'),
  ('CIENCIAS_NATUREZA', 'ECOLOGIA', 'Ecologia'),
  ('CIENCIAS_NATUREZA', 'MECANICA', 'Física: mecânica'),
  ('REDACAO', 'ESTRUTURA_DISSERTATIVA', 'Estrutura dissertativo-argumentativa'),
  ('REDACAO', 'PROPOSTA_INTERVENCAO', 'Proposta de intervenção')
) AS seed(subject_code, code, name) ON seed.subject_code = s.code
ON CONFLICT (subject_id, code) DO UPDATE SET name = EXCLUDED.name, active = true, updated_at = now();

INSERT INTO catalog.concepts (topic_id, code, name)
SELECT t.id, 'BASE', t.name
FROM catalog.topics t
WHERE t.code IN (
  'INTERPRETACAO_TEXTO', 'PORCENTAGEM', 'FUNCOES', 'HISTORIA_BRASIL',
  'GEOPOLITICA', 'ECOLOGIA', 'MECANICA', 'ESTRUTURA_DISSERTATIVA'
)
ON CONFLICT (topic_id, code) DO UPDATE SET name = EXCLUDED.name, active = true, updated_at = now();

ALTER TABLE catalog.onboarding_options ENABLE ROW LEVEL SECURITY;
CREATE POLICY onboarding_options_public_read ON catalog.onboarding_options
  FOR SELECT USING (active);
GRANT SELECT ON catalog.onboarding_options TO app_runtime, app_worker, app_readonly;
GRANT SELECT ON catalog.subjects, catalog.topics, catalog.concepts TO app_runtime;
