import { describe, expect, it } from 'vitest';
import { isUuid } from '../shared/uuid.js';
import { ragDocumentIds, ragPartId } from './agent-document-parts.js';

const id = '00000000-0000-4000-8000-000000000009';

describe('agent document parts', () => {
  it('primeira parte usa o id do documento e as demais são UUIDs estáveis e distintos', () => {
    expect(ragPartId(id, 0)).toBe(id);
    const parts = [1, 2, 3].map((index) => ragPartId(id, index));
    expect(parts.every(isUuid)).toBe(true);
    expect(new Set([id, ...parts]).size).toBe(4);
    expect(ragPartId(id, 2)).toBe(parts[1]);
  });

  it('recusa índice fora do limite do RAG', () => {
    expect(() => ragPartId(id, -1)).toThrow();
    expect(() => ragPartId(id, 200)).toThrow();
  });

  it('documento antigo sem partes usa só o próprio id', () => {
    expect(ragDocumentIds({ id, ragPartIds: [] })).toEqual([id]);
    expect(ragDocumentIds({ id, ragPartIds: [id, 'x'] })).toEqual([id, 'x']);
  });
});
