-- Revisão dos materiais enviados pelo painel (BR-IMPORT-010): a equipe abre o material (com o
-- aluno e o texto) e marca se aprova ou não o conteúdo para a base. Só marca; nada entra no
-- catálogo sem a curadoria (ADR 008). O motivo fica na auditoria. Colunas aditivas.
ALTER TABLE learning.content_imports
  ADD COLUMN review_status text CHECK (review_status IS NULL OR review_status IN ('APPROVED', 'REJECTED')),
  ADD COLUMN reviewed_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at timestamptz;

-- A auditoria ganha o alvo CONTENT_IMPORT (lista completa, como a 063).
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'EMAIL', 'PAYMENTS', 'TERMS', 'RECOMMENDATION',
    'CONTENT_IMPORT'
  ));
