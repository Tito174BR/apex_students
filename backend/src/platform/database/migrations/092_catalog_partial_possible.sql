-- Programa de catálogo com conteúdo parcial (BR-CONTENT-011) e assunto "possível" no programa
-- (BR-CONTENT-012). Aditivo: o padrão mantém tudo como estava (completo, assunto do programa).
ALTER TABLE catalog.programs
  ADD COLUMN coverage text NOT NULL DEFAULT 'COMPLETE'
    CHECK (coverage IN ('COMPLETE', 'PARTIAL'));

-- Por programa, não por assunto: o mesmo assunto pode ser certo num programa e aposta em outro.
ALTER TABLE catalog.program_topics
  ADD COLUMN possible boolean NOT NULL DEFAULT false;
