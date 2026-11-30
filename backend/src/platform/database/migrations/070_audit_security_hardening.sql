-- Correções incrementais do relatório de segurança de 2026-11.
-- Migrações antigas são imutáveis; este é o próximo número livre.

-- Limpeza diária de sessões não deve varrer toda a tabela.
CREATE INDEX auth_sessions_expires_idx
  ON identity.auth_sessions (expires_at);
CREATE INDEX auth_sessions_revoked_idx
  ON identity.auth_sessions (revoked_at)
  WHERE revoked_at IS NOT NULL;

-- Reservas atômicas da cota atualizam o mesmo evento após a resposta da IA.
CREATE INDEX usage_events_created_idx
  ON ai.usage_events (created_at DESC);
CREATE POLICY usage_events_service_update ON ai.usage_events
  FOR UPDATE
  USING (platform.is_privileged())
  WITH CHECK (platform.is_privileged());

-- Evita consultar a Aurora Payments a cada abertura da tela de assinatura.
ALTER TABLE billing.subscriptions
  ADD COLUMN provider_checked_at timestamptz;
CREATE INDEX subscriptions_provider_checked_idx
  ON billing.subscriptions (provider_checked_at)
  WHERE provider_subscription_id IS NOT NULL;
