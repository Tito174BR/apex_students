-- Exclusão de conta (BR-AUTH-004 a 007): o que precisa sobreviver à exclusão e a
-- limpeza da trilha de auditoria.

-- Assinaturas de contas excluídas: o serviço de pagamentos ainda pode mandar eventos
-- (o cancelamento, por exemplo). Guardar só o id remoto evita que a fila reenvie para sempre.
CREATE TABLE billing.deleted_subscriptions (
  provider_subscription_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON billing.deleted_subscriptions TO app_runtime;
ALTER TABLE billing.deleted_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.deleted_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY deleted_subscriptions_service ON billing.deleted_subscriptions
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- Banimento que sobrevive à exclusão: sem isto, quem foi banido apagaria a conta e
-- criaria outra com o mesmo e-mail. Guarda só o hash (SHA-256) do e-mail normalizado.
CREATE TABLE identity.banned_emails (
  email_hash text PRIMARY KEY CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  banned_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON identity.banned_emails TO app_runtime;
ALTER TABLE identity.banned_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.banned_emails FORCE ROW LEVEL SECURITY;
-- O cadastro consulta antes de existir uma conta, então a leitura é do serviço.
CREATE POLICY banned_emails_service ON identity.banned_emails
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());

-- A auditoria copia linhas inteiras de identity.users (e-mail e hash da senha) para
-- old_data/new_data. Na exclusão esses registros são apagados: a LGPD pesa mais que o
-- histórico. A função existe porque o papel da aplicação não escreve na auditoria.
CREATE FUNCTION platform.purge_user_audit(p_user uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, platform AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM platform.audit_log
   WHERE actor_user_id = p_user
      OR row_id = p_user::text
      OR old_data ->> 'id' = p_user::text
      OR old_data ->> 'user_id' = p_user::text
      OR old_data ->> 'student_id' = p_user::text
      OR new_data ->> 'id' = p_user::text
      OR new_data ->> 'user_id' = p_user::text
      OR new_data ->> 'student_id' = p_user::text;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;
REVOKE ALL ON FUNCTION platform.purge_user_audit(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.purge_user_audit(uuid) TO app_runtime;

-- A exclusão roda como serviço e precisa ler, transferir e apagar o que é da conta nas
-- tabelas com política por organização (sem isso o RLS esconde as linhas e a exclusão
-- falha na chave estrangeira). Valem só para o papel privilegiado; a aplicação, agindo
-- como estudante, continua presa à própria organização.
CREATE POLICY organizations_privileged ON identity.organizations
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY organization_members_privileged ON identity.organization_members
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
-- DELETE com WHERE também precisa passar pela política de leitura, por isso FOR ALL.
CREATE POLICY conversations_privileged ON ai.conversations
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY agent_documents_privileged ON agent.documents
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY agent_memories_privileged ON agent.memories
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
CREATE POLICY agent_tool_executions_privileged ON agent.tool_executions
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
