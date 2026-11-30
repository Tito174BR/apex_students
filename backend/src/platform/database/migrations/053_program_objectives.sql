-- Objetivo de estudo derivado de cada programa publicado no catálogo.
-- Sem isto, learning.student_objectives/objective_topics nunca eram
-- preenchidos e as rotas /users/me (plano, progresso, trilha, conclusão de
-- sessão) não encontravam assuntos. O objetivo é uma projeção do programa:
-- é recriado na aprovação do catálogo e não guarda dado do estudante.

ALTER TABLE learning.objectives
  ADD COLUMN program_id uuid UNIQUE REFERENCES catalog.programs(id) ON DELETE CASCADE;

GRANT INSERT, UPDATE, DELETE ON learning.objective_topics TO app_runtime;

CREATE FUNCTION learning.sync_program_objective(p_program uuid)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_objective uuid;
BEGIN
  INSERT INTO learning.objectives (type, name, exam_blueprint_id, program_id)
  SELECT CASE
           WHEN p.exam_blueprint_id IS NOT NULL THEN 'EXAM'::learning.objective_type
           WHEN p.level IS NOT NULL THEN 'COURSE'::learning.objective_type
           ELSE 'FREE_STUDY'::learning.objective_type
         END,
         p.name, p.exam_blueprint_id, p.id
    FROM catalog.programs p
   WHERE p.id = p_program
  ON CONFLICT (program_id) DO UPDATE SET
    type = EXCLUDED.type,
    name = EXCLUDED.name,
    exam_blueprint_id = EXCLUDED.exam_blueprint_id,
    updated_at = now()
  RETURNING id INTO v_objective;

  IF v_objective IS NULL THEN
    RETURN NULL;
  END IF;

  DELETE FROM learning.objective_topics WHERE objective_id = v_objective;
  INSERT INTO learning.objective_topics (objective_id, topic_id, unit_order, topic_order)
  SELECT v_objective, pt.topic_id, ps.subject_order, pt.topic_order
    FROM catalog.program_topics pt
    JOIN catalog.topics t ON t.id = pt.topic_id
    JOIN catalog.program_subjects ps
      ON ps.program_id = pt.program_id AND ps.subject_id = t.subject_id
   WHERE pt.program_id = p_program;

  RETURN v_objective;
END;
$$;

GRANT EXECUTE ON FUNCTION learning.sync_program_objective(uuid) TO app_runtime;

-- Programas já aprovados antes desta migration.
SELECT learning.sync_program_objective(id) FROM catalog.programs;
