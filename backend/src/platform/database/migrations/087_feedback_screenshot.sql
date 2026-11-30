-- Captura de tela no reporte de questão (BR-STUDY-013): o aluno cola um print que mostra o problema.
-- O arquivo fica no armazenamento de objetos; o banco guarda só a chave opaca e o tipo (AGENTS §9).
-- Colunas aditivas e opcionais; imagem antiga em rollback ignora.
ALTER TABLE platform.feedback
  ADD COLUMN screenshot_key text
    CHECK (screenshot_key IS NULL OR char_length(screenshot_key) <= 300),
  ADD COLUMN screenshot_type text
    CHECK (screenshot_type IS NULL OR screenshot_type IN ('image/png', 'image/jpeg', 'image/webp'));
