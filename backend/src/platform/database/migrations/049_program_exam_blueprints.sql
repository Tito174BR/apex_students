-- Exam-target programs are discoverable only through a current Exam Blueprint.
ALTER TABLE catalog.programs
  ADD COLUMN exam_blueprint_id uuid REFERENCES exam.blueprints(id) ON DELETE RESTRICT,
  ADD CONSTRAINT programs_exam_blueprint_consistent CHECK (
    (goal IN ('enem', 'vestibular') AND exam_blueprint_id IS NOT NULL)
    OR (goal NOT IN ('enem', 'vestibular') AND exam_blueprint_id IS NULL)
  );

CREATE INDEX programs_exam_blueprint_idx
  ON catalog.programs (exam_blueprint_id)
  WHERE exam_blueprint_id IS NOT NULL;
