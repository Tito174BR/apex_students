// Falha de infraestrutura (armazenamento, serviço de leitura) não é erro do aluno: a mensagem crua
// do Node traz endereço interno (`connect ECONNREFUSED 127.0.0.1:9000`) e não deve chegar à tela.

const NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
]);

export const DOCUMENTS_UNAVAILABLE =
  'O armazenamento ou a leitura de documentos está indisponível agora. Tente de novo em instantes.';

/** Erro de rede ou de tempo esgotado, também quando vem embrulhado em `cause` (como o `fetch`). */
export function isSystemError(error: unknown): boolean {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 4 && current && typeof current === 'object';
    depth++
  ) {
    const { code, name, cause } = current as {
      code?: unknown;
      name?: unknown;
      cause?: unknown;
    };
    if (typeof code === 'string' && NETWORK_CODES.has(code)) return true;
    if (name === 'TimeoutError' || name === 'AbortError') return true;
    current = cause;
  }
  return error instanceof TypeError && error.message === 'fetch failed';
}

export class DuplicateDocumentError extends Error {
  constructor() {
    super(
      'Este arquivo já foi enviado para esta organização. Se ele falhou na leitura, use "Reindexar" na lista.',
    );
  }
}

/** O registro existe, mas o arquivo não está no object storage deste ambiente. */
export class DocumentFileMissingError extends Error {
  constructor() {
    super(
      'O arquivo original não está mais disponível. Remova este documento e envie de novo.',
    );
  }
}

/** Violação do índice único (organização + conteúdo): o mesmo arquivo enviado duas vezes. */
export function isDuplicateDocument(error: unknown): boolean {
  const e = error as {
    code?: unknown;
    constraint?: unknown;
    message?: unknown;
    original?: { code?: unknown; constraint?: unknown };
  };
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const code = e?.code ?? e?.original?.code;
  const all = `${text(e?.constraint)} ${text(e?.original?.constraint)} ${text(e?.message)}`;
  return (
    (code === '23505' || all.includes('duplicate key')) &&
    all.includes('content_hash')
  );
}
