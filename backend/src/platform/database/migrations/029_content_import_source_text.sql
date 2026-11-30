-- O texto do arquivo importado passa a ser guardado (decidido em 2026-11-12, muda o
-- BR-IMPORT-001): professores cobram em prova o material que eles mesmos escreveram, então o
-- texto serve de contexto ao ensinar e para conferir se o assunto achado pela IA está no
-- arquivo (BR-IMPORT-009). Só o dono lê (RLS da tabela); apagar a importação apaga o texto.
-- `analysis_notice` diz por que a análise usou os títulos em vez da IA. Imagem antiga em
-- rollback ignora as colunas.
ALTER TABLE learning.content_imports
  ADD COLUMN source_text text
    CHECK (source_text IS NULL OR char_length(source_text) <= 500000),
  ADD COLUMN analysis_notice text
    CHECK (analysis_notice IS NULL OR analysis_notice IN ('AI_UNAVAILABLE', 'AI_QUOTA'));
