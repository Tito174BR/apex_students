-- Pesquisa na web que falhou não gasta a cota do mês (BR-PERSONAL-003). A tabela continua sem
-- DELETE: a linha fica e ganha `refunded_at`, que a contagem do mês ignora. O app só pode
-- gravar esta coluna (UPDATE por coluna), nunca mudar `user_id` nem `created_at`.
ALTER TABLE learning.research_usage ADD COLUMN refunded_at timestamptz;
GRANT UPDATE (refunded_at) ON learning.research_usage TO app_runtime;
