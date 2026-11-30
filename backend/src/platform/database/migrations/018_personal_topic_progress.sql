-- Progresso do assunto pessoal (BR-PERSONAL-006): a mesma regra pura de core/study/topic-progress,
-- sem questões (só a autoavaliação), gravada no próprio assunto. Continua fora de
-- learning.topic_progress: não entra no rank.

ALTER TABLE learning.personal_topics
  ADD COLUMN status text NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (status IN ('NOT_STARTED', 'LEARNING', 'REVIEWING', 'MASTERED')),
  ADD COLUMN mastery numeric(5,4) NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 1),
  ADD COLUMN sessions integer NOT NULL DEFAULT 0 CHECK (sessions >= 0),
  ADD COLUMN review_stage smallint NOT NULL DEFAULT 0 CHECK (review_stage BETWEEN 0 AND 4),
  ADD COLUMN last_studied_at timestamptz,
  ADD COLUMN next_review_at timestamptz;
