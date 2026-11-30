-- Blueprint de prova criado pela aprovação humana de uma importação com fonte
-- OFFICIAL (BR-CONTENT-007). A API passa a escrever em exam.*, mas só como
-- REVIEWER, ADMIN ou SERVICE; leitura continua pública, como no catálogo (007).

ALTER TABLE exam.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam.blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam.blueprint_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam.blueprint_topics ENABLE ROW LEVEL SECURITY;

CREATE POLICY exams_public_read ON exam.exams FOR SELECT USING (true);
CREATE POLICY blueprints_public_read ON exam.blueprints FOR SELECT USING (true);
CREATE POLICY blueprint_subjects_public_read ON exam.blueprint_subjects FOR SELECT USING (true);
CREATE POLICY blueprint_topics_public_read ON exam.blueprint_topics FOR SELECT USING (true);

CREATE POLICY exams_reviewer_write ON exam.exams FOR INSERT
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY exams_reviewer_update ON exam.exams FOR UPDATE
  USING (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'))
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY blueprints_reviewer_write ON exam.blueprints FOR INSERT
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY blueprint_subjects_reviewer_write ON exam.blueprint_subjects FOR INSERT
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));
CREATE POLICY blueprint_topics_reviewer_write ON exam.blueprint_topics FOR INSERT
  WITH CHECK (platform.current_role() IN ('REVIEWER', 'ADMIN', 'SERVICE'));

-- Sem UPDATE/DELETE em blueprints: versão publicada é imutável; correção é nova versão.
GRANT INSERT, UPDATE ON exam.exams TO app_runtime;
GRANT INSERT ON exam.blueprints, exam.blueprint_subjects, exam.blueprint_topics TO app_runtime;
