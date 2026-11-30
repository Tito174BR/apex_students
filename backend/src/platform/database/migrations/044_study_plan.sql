-- Plano de estudo da conta (respostas do onboarding, objetivos, disciplinas
-- removidas). Guardado como documento validado por core/study/study-plan.ts;
-- aqui ficam só integridade e isolamento (cada um lê e escreve o seu).

CREATE TABLE learning.study_plans (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_plans_size CHECK (pg_column_size(plan) <= 262144)
);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON learning.study_plans
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON learning.study_plans TO app_runtime;

ALTER TABLE learning.study_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning.study_plans FORCE ROW LEVEL SECURITY;

CREATE POLICY study_plans_owner ON learning.study_plans
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
