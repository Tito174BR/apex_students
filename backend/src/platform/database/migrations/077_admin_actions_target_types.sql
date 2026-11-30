-- A 025 recriou a checagem sem SUPPORT_TICKET e a 027 sem DEVIN_JOB: a auditoria do Devin
-- falhava. Esta versão reúne todos os alvos e inclui PREDICTION_MODEL (BR-STUDY-013).
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL'
  ));
