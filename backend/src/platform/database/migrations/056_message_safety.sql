-- Segurança das mensagens: marcas de conteúdo sinalizado, ocorrências por conta
-- (base do grau de suspeita) e denúncia de mensagem. As regras de detecção e de
-- grau ficam em core/social/message-safety.ts.

ALTER TABLE social.messages
  ADD COLUMN safety_flags text[] NOT NULL DEFAULT '{}'
    CHECK (safety_flags <@ ARRAY['SEXUAL_CONTENT', 'CONTACT_EXCHANGE']::text[]),
  ADD COLUMN safety_level text NOT NULL DEFAULT 'NONE'
    CHECK (safety_level IN ('NONE', 'LOW', 'MEDIUM', 'HIGH'));

CREATE TABLE social.message_reports (
  message_id uuid NOT NULL REFERENCES social.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE social.message_safety_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES social.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('SEXUAL_BLOCKED', 'CONTACT_EXCHANGE', 'REPORTED_BY_OTHER')),
  conversation_id uuid REFERENCES social.conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES social.messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX message_safety_events_user_idx
  ON social.message_safety_events (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON social.message_reports, social.message_safety_events TO app_runtime;

ALTER TABLE social.message_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE social.message_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE social.message_safety_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE social.message_safety_events FORCE ROW LEVEL SECURITY;

-- Denúncia: só de mensagem alheia que a pessoa pode ler (a política de messages
-- vale na subconsulta). Quem denuncia vê apenas as próprias denúncias.
CREATE POLICY message_reports_own_read ON social.message_reports FOR SELECT
  USING (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY message_reports_insert ON social.message_reports FOR INSERT
  WITH CHECK (
    user_id = platform.current_user_id()
    AND EXISTS (
      SELECT 1 FROM social.messages m
       WHERE m.id = message_reports.message_id
         AND m.sender_id <> platform.current_user_id()
    )
  );

-- Ocorrências: cada conta lê as suas. A conta escreve as próprias e quem denuncia
-- registra a ocorrência REPORTED_BY_OTHER contra o autor da mensagem denunciada.
CREATE POLICY message_safety_events_own_read ON social.message_safety_events FOR SELECT
  USING (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY message_safety_events_insert ON social.message_safety_events FOR INSERT
  WITH CHECK (
    user_id = platform.current_user_id()
    OR (
      kind = 'REPORTED_BY_OTHER'
      AND message_id IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM social.message_reports r
          JOIN social.messages m ON m.id = r.message_id
         WHERE r.message_id = message_safety_events.message_id
           AND r.user_id = platform.current_user_id()
           AND m.sender_id = message_safety_events.user_id
      )
    )
  );
