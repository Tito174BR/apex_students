CREATE SCHEMA IF NOT EXISTS billing;
CREATE SCHEMA IF NOT EXISTS social;

CREATE TYPE billing.plan_code AS ENUM ('FREE', 'PRO', 'APEX');

CREATE TABLE billing.plans (
  code billing.plan_code PRIMARY KEY,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  price_suffix text,
  description text NOT NULL,
  featured boolean NOT NULL DEFAULT false,
  monthly_ai_tokens integer NOT NULL CHECK (monthly_ai_tokens >= 0),
  daily_questions integer NOT NULL CHECK (daily_questions >= 0),
  max_active_objectives integer NOT NULL CHECK (max_active_objectives > 0),
  features jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(features) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO billing.plans
  (code, name, price_cents, price_suffix, description, featured,
   monthly_ai_tokens, daily_questions, max_active_objectives, features)
VALUES
  ('FREE', 'Gratuito', 0, NULL,
   'O essencial para começar a estudar com IA hoje mesmo.', false,
   30000, 10, 1,
   '[{"icon":"bi-chat-dots","label":"Tutor IA — até 10 perguntas por dia"},{"icon":"bi-kanban","label":"Plano de estudos básico"},{"icon":"bi-journal-check","label":"Banco de questões com acesso limitado"},{"icon":"bi-layers","label":"Flashcards manuais"},{"icon":"bi-book","label":"1 matéria ativa por vez"}]'::jsonb),
  ('PRO', 'Pro', 1990, '/mês',
   'Mais profundidade para quem estuda todos os dias.', false,
   300000, 100, 5,
   '[{"icon":"bi-check-circle","label":"Tudo do Gratuito"},{"icon":"bi-chat-dots","label":"Até 100 perguntas por dia"},{"icon":"bi-graph-up-arrow","label":"Plano de estudos adaptativo"},{"icon":"bi-layers","label":"Resumos e flashcards automáticos"},{"icon":"bi-book","label":"Até 5 matérias ativas"}]'::jsonb),
  ('APEX', 'Apex', 3490, '/mês',
   'Para quem quer o máximo de personalização e prioridade.', true,
   1000000, 500, 10,
   '[{"icon":"bi-check-circle","label":"Tudo do Pro"},{"icon":"bi-lightning-charge","label":"Prioridade nas respostas da IA"},{"icon":"bi-graph-up-arrow","label":"Acompanhamento avançado"},{"icon":"bi-stars","label":"Acesso antecipado a novas ferramentas"},{"icon":"bi-headset","label":"Suporte prioritário"}]'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  price_cents = EXCLUDED.price_cents,
  price_suffix = EXCLUDED.price_suffix,
  description = EXCLUDED.description,
  featured = EXCLUDED.featured,
  monthly_ai_tokens = EXCLUDED.monthly_ai_tokens,
  daily_questions = EXCLUDED.daily_questions,
  max_active_objectives = EXCLUDED.max_active_objectives,
  features = EXCLUDED.features,
  updated_at = now();

ALTER TABLE identity.users
  ADD COLUMN IF NOT EXISTS plan_code billing.plan_code NOT NULL DEFAULT 'FREE';

ALTER TABLE identity.users
  DROP CONSTRAINT IF EXISTS users_plan_code_fkey;

ALTER TABLE identity.users
  ADD CONSTRAINT users_plan_code_fkey
  FOREIGN KEY (plan_code) REFERENCES billing.plans(code) ON DELETE RESTRICT;

ALTER TABLE billing.plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY plans_public_read ON billing.plans FOR SELECT USING (true);

GRANT USAGE ON SCHEMA billing TO app_runtime, app_worker, app_readonly;
GRANT SELECT ON billing.plans TO app_runtime, app_worker, app_readonly;
GRANT UPDATE (plan_code) ON identity.users TO app_worker;

ALTER TABLE platform.outbox_jobs
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS outbox_jobs_idempotency_uq
  ON platform.outbox_jobs (job_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TYPE social.profile_visibility AS ENUM ('PUBLIC', 'PRIVATE');

CREATE TABLE social.profiles (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,30}$'),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 280),
  visibility social.profile_visibility NOT NULL DEFAULT 'PUBLIC',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX social_profiles_visibility_idx
  ON social.profiles (visibility, username);

CREATE TRIGGER social_profiles_updated_at
  BEFORE UPDATE ON social.profiles
  FOR EACH ROW EXECUTE FUNCTION platform.set_updated_at();

ALTER TABLE social.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY social_profiles_public_read ON social.profiles
  FOR SELECT USING (visibility = 'PUBLIC' OR user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY social_profiles_owner_write ON social.profiles
  FOR ALL USING (user_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());

GRANT USAGE ON SCHEMA social TO app_runtime, app_worker, app_readonly;
GRANT SELECT ON social.profiles TO app_runtime, app_worker, app_readonly;
GRANT INSERT, UPDATE, DELETE ON social.profiles TO app_runtime;
