-- E-mails avulsos enviados pela equipe (parcerias, comunicados). O SMTP não guarda cópia
-- em "Enviados"; o histórico fica aqui e o painel só lê. Quem grava é o
-- `npm run email:send`, com a credencial de migração, fora da aplicação.

CREATE TABLE platform.sent_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_address text NOT NULL CHECK (char_length(to_address) BETWEEN 3 AND 1000),
  cc_address text CHECK (cc_address IS NULL OR char_length(cc_address) <= 1000),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  text_body text NOT NULL,
  html_body text,
  message_id text,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sent_emails_sent_idx ON platform.sent_emails (sent_at DESC);

GRANT SELECT ON platform.sent_emails TO app_runtime;
ALTER TABLE platform.sent_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.sent_emails FORCE ROW LEVEL SECURITY;
CREATE POLICY sent_emails_privileged_read ON platform.sent_emails FOR SELECT
  USING (platform.is_privileged());
CREATE POLICY sent_emails_service_insert ON platform.sent_emails FOR INSERT
  WITH CHECK (platform.current_role() = 'SERVICE');
