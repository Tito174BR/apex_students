// Documento grande vai ao apex-rag em partes (BR-CONTENT-009). O /ingest substitui
// tudo o que existe com o mesmo id, então cada parte tem id próprio: a primeira usa
// o id do documento e as demais derivam dele de forma determinística, de modo que
// reindexar regrava as mesmas partes em vez de duplicá-las.

import { createHash } from 'node:crypto';

/** O /retrieve do RAG aceita no máximo 200 ids por chamada. */
export const MAX_RAG_PARTS = 200;

export function ragPartId(documentId: string, index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_RAG_PARTS)
    throw new Error('invalid document part index');
  if (index === 0) return documentId;
  const hex = createHash('sha256')
    .update(`${documentId}:part:${index}`)
    .digest('hex');
  // Formato UUID v4 (versão e variante fixas) para passar na validação do RAG.
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/** Ids do documento no RAG; documento indexado antes das partes usa só o próprio id. */
export function ragDocumentIds(document: {
  id: string;
  ragPartIds: string[];
}): string[] {
  return document.ragPartIds.length ? document.ragPartIds : [document.id];
}
