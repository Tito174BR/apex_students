-- Vínculo da conta com assinaturas da Aurora Payments (serviço externo de
-- pagamentos). Aqui fica só a referência e a cópia do último estado lido;
-- preço, cobranças e dados do pagador (CPF, endereço) ficam no serviço.

CREATE SCHEMA IF NOT EXISTS billing;
GRANT USAGE ON SCHEMA billing TO app_runtime;

CREATE TABLE billing.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('pro', 'apex')),
  method text NOT NULL CHECK (method IN ('PIX', 'CREDIT_CARD')),
  -- Repetida em cada tentativa do mesmo pedido: o serviço não cria duas cobranças.
  idempotency_key text NOT NULL UNIQUE
    CHECK (idempotency_key ~ '^[a-zA-Z0-9_-]{12,128}$'),
  provider_subscription_id uuid UNIQUE,
  status text NOT NULL DEFAULT 'CREATING'
    CHECK (status ~ '^[A-Z_]{3,40}$'),
  paid_until date,
  checkout_url text CHECK (checkout_url IS NULL OR checkout_url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Uma assinatura aberta por conta (BR-SUBSCRIPTION-004).
CREATE UNIQUE INDEX subscriptions_one_open_per_user
  ON billing.subscriptions (user_id)
  WHERE status NOT IN ('CANCELED', 'FAILED');
CREATE INDEX subscriptions_user_created_idx
  ON billing.subscriptions (user_id, created_at DESC);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON billing.subscriptions
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON billing.subscriptions TO app_runtime;

ALTER TABLE billing.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.subscriptions FORCE ROW LEVEL SECURITY;

CREATE POLICY subscriptions_owner ON billing.subscriptions
  USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
