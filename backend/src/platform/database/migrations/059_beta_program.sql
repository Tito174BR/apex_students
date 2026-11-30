-- Programa beta (BR-SUBSCRIPTION-009): quem entra até o prazo ganha o plano Apex
-- por 6 meses. As datas e o plano são calculados em core/subscription/beta.ts; aqui
-- só fica o registro da entrada, uma por conta.

CREATE TABLE identity.beta_enrollments (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('pro', 'apex')),
  enrolled_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  welcome_seen_at timestamptz,
  CONSTRAINT beta_expiry_after_enrollment CHECK (expires_at > enrolled_at)
);

GRANT SELECT, INSERT, UPDATE ON identity.beta_enrollments TO app_runtime;

ALTER TABLE identity.beta_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.beta_enrollments FORCE ROW LEVEL SECURITY;

-- O selo "beta tester" aparece no perfil para todo mundo, então qualquer conta
-- autenticada lê a existência da entrada; a API só expõe um booleano. Só o serviço
-- escreve (a entrada acontece no login) e só a própria conta marca a boas-vindas.
CREATE POLICY beta_enrollments_read ON identity.beta_enrollments FOR SELECT
  USING (platform.current_user_id() IS NOT NULL OR platform.is_privileged());
CREATE POLICY beta_enrollments_service_insert ON identity.beta_enrollments FOR INSERT
  WITH CHECK (platform.is_privileged());
CREATE POLICY beta_enrollments_own_update ON identity.beta_enrollments FOR UPDATE
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
