-- BR-STUDY-012: o aluno escolhe quais assuntos do programa do objetivo quer estudar.
-- Guardamos os que ele tirou: assunto novo no programa entra marcado por padrão.
ALTER TABLE learning.student_objectives
  ADD COLUMN excluded_topic_ids uuid[] NOT NULL DEFAULT '{}';
