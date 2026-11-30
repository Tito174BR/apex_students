-- Lista completa dos alvos da auditoria depois do merge com o master. A 043 do master
-- (PAYMENTS) pode rodar depois da 051 (EMAIL) e da 057 (TERMS) em quem já tinha estas, e
-- recriaria a regra sem EMAIL e TERMS. Esta roda por último e repõe todos.
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'EMAIL', 'PAYMENTS', 'TERMS'
  ));
