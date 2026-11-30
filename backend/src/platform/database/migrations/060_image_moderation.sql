-- Moderação de imagens (BR-SOCIAL-011 a 013): nova ocorrência para tentativas
-- barradas com certeza alta, leitura das ocorrências pelo servidor (para marcar
-- contas suspeitas aos outros) e registro de banimentos.

ALTER TABLE social.message_safety_events
  DROP CONSTRAINT message_safety_events_kind_check;
ALTER TABLE social.message_safety_events
  ADD CONSTRAINT message_safety_events_kind_check
  CHECK (kind IN ('SEXUAL_BLOCKED', 'CONTACT_EXCHANGE', 'REPORTED_BY_OTHER', 'IMAGE_STRIKE'));

-- A API nunca devolve as ocorrências em si: só o grau calculado (nenhum/baixo/médio/
-- alto) aparece no perfil, quando é médio ou alto. Por isso qualquer conta
-- autenticada precisa poder lê-las no servidor para calcular o grau de outra.
DROP POLICY message_safety_events_own_read ON social.message_safety_events;
CREATE POLICY message_safety_events_read ON social.message_safety_events FOR SELECT
  USING (platform.current_user_id() IS NOT NULL OR platform.is_privileged());

CREATE TABLE identity.account_bans (
  user_id uuid PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  banned_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON identity.account_bans TO app_runtime;
ALTER TABLE identity.account_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.account_bans FORCE ROW LEVEL SECURITY;
-- Só o serviço registra e consulta banimentos (reversão será do painel de admin).
CREATE POLICY account_bans_service ON identity.account_bans
  USING (platform.is_privileged()) WITH CHECK (platform.is_privileged());
