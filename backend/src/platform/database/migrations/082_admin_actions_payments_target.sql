-- Auditoria das mudanças feitas na Aurora Payments pelo painel (preço, integração, webhook).
-- BR-ADMIN-011. Mantém todos os alvos da 038.
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'PAYMENTS'
  ));
