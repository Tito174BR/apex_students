-- Envio de e-mail pelo painel admin (decisão do painel, não do aluno).
-- 1) A auditoria ganha o tipo de alvo EMAIL. A lista também mantém 'PAYMENTS', que o banco
--    compartilhado já tem (migration 043 de outro branch, usada por outro código): sem ele esta
--    migration falha ao validar as linhas de auditoria de pagamentos que já existem.
-- 2) O app grava o e-mail enviado em platform.sent_emails: antes só o papel SERVICE inseria e o
--    app_runtime só lia, então todo envio do painel falhava ao registrar. Só INSERT, só ADMIN.
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'EMAIL', 'PAYMENTS'
  ));

GRANT INSERT ON platform.sent_emails TO app_runtime;
CREATE POLICY sent_emails_admin_insert ON platform.sent_emails
  FOR INSERT WITH CHECK (platform.current_role() = 'ADMIN');
