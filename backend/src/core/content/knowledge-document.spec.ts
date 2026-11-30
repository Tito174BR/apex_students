import { describe, expect, it } from 'vitest';
import {
  assertKnowledgeContentType,
  chunkKnowledgeText,
  decodeKnowledgeText,
  validateKnowledgeDocumentMetadata,
} from './knowledge-document.js';

describe('knowledge documents', () => {
  it('chunks uploaded text without inventing content', () => {
    const chunks = chunkKnowledgeText(
      `Primeiro parágrafo.\n\n${'segundo '.repeat(100)}`,
      500,
    );
    expect(chunks.join('')).not.toContain('undefined');
    expect(chunks.every((chunk) => chunk.length <= 500)).toBe(true);
    expect(chunks.join('\n\n')).toContain('Primeiro parágrafo.');
  });

  it('accepts governed metadata and rejects binary formats', () => {
    expect(
      validateKnowledgeDocumentMetadata({
        title: 'Pesquisa do Paulo',
        authority: 'INSTITUTIONAL',
        researcher: 'Paulo',
      }),
    ).toMatchObject({ title: 'Pesquisa do Paulo', sourceUrl: null });
    expect(() => assertKnowledgeContentType('application/pdf')).toThrow(
      'unsupported document content type',
    );
    expect(decodeKnowledgeText(new TextEncoder().encode('conteúdo'))).toBe(
      'conteúdo',
    );
  });
});
