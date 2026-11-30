-- Os corações por plano subiram de 10 para 35 / 70 / 120 (BR-AI-008, `HEART_RULES`), mas o CHECK da
-- 016 continuou em `hearts <= 10`: o primeiro gasto de quem não tinha registro (e a reposição
-- semanal ao máximo) violava a restrição e a geração de questões voltava 502.
-- O teto de cada plano é do Core (`clampToPlan`); o banco só barra valor negativo ou absurdo.
ALTER TABLE ai.question_hearts DROP CONSTRAINT question_hearts_hearts_check;
ALTER TABLE ai.question_hearts
  ADD CONSTRAINT question_hearts_hearts_check CHECK (hearts >= 0 AND hearts <= 1000);
