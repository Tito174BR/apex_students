-- BR-STUDY-008: o objetivo livre do aluno tem como nome o rótulo do objetivo
-- principal ("ENEM"), não o id do cadastro ("enem"). Renomeia os que estão com
-- o id. Reexecutável: nenhum rótulo casa com um id. Rollback: o mesmo UPDATE
-- com as colunas de VALUES trocadas.
UPDATE com as colunas
-- de VALUES trocadas.
UPDATE learning.objectives AS objective
SET name = label.name, updated_at = now()
FROM (VALUES
  ('enem', 'ENEM'),
  ('vestibular', 'Vestibular'),
  ('concurso', 'Concurso público'),
  ('faculdade-pos', 'Faculdade ou pós-graduação'),
  ('tecnico', 'Curso técnico'),
  ('reforco', 'Reforço escolar'),
  ('livre', 'Estudo livre')
) AS label(goal, name)
WHERE objective.type = 'FREE_STUDY'
  AND objective.name = label.goal;
