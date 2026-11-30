import { describe, expect, it } from 'vitest';
import {
  buildPreview,
  canPreviewDocument,
  PREVIEW_ITEM_CHARS,
  PREVIEW_MAX_ITEMS,
  previewSourceOf,
  textOutline,
} from './agent-document-preview.js';

describe('prévia de documento do Agent (BR-CONTENT-010)', () => {
  const owner = 'u-owner';
  const doc = (
    visibility: 'PRIVATE' | 'ORGANIZATION',
    reviewStatus: 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED',
  ) => ({ visibility, reviewStatus, ownerUserId: owner });

  it('dono sempre lê; privado de outro nunca', () => {
    expect(
      canPreviewDocument(doc('PRIVATE', 'NOT_REQUIRED'), owner, 'MEMBER'),
    ).toBe(true);
    expect(
      canPreviewDocument(doc('ORGANIZATION', 'PENDING'), owner, 'VIEWER'),
    ).toBe(true);
    expect(
      canPreviewDocument(doc('PRIVATE', 'NOT_REQUIRED'), 'x', 'OWNER'),
    ).toBe(false);
  });

  it('da organização: aprovado para todos; pendente só OWNER/ADMIN', () => {
    expect(
      canPreviewDocument(doc('ORGANIZATION', 'APPROVED'), 'x', 'VIEWER'),
    ).toBe(true);
    expect(
      canPreviewDocument(doc('ORGANIZATION', 'PENDING'), 'x', 'MEMBER'),
    ).toBe(false);
    expect(
      canPreviewDocument(doc('ORGANIZATION', 'PENDING'), 'x', 'ADMIN'),
    ).toBe(true);
    expect(
      canPreviewDocument(doc('ORGANIZATION', 'REJECTED'), 'x', 'OWNER'),
    ).toBe(true);
  });

  it('escolhe a leitura pela extensão', () => {
    expect(previewSourceOf('a.MD')).toBe('TEXT');
    expect(previewSourceOf('a.txt')).toBe('TEXT');
    expect(previewSourceOf('a.pdf')).toBe('EXTRACT');
    expect(previewSourceOf('a.docx')).toBe('EXTRACT');
    expect(previewSourceOf('a.ts')).toBe('UNSUPPORTED');
    expect(previewSourceOf('sem-extensao')).toBe('UNSUPPORTED');
  });

  it('organiza por assunto, com os pontos de cada um', () => {
    const preview = buildPreview(
      textOutline(
        [
          '# Conjuntos numéricos',
          '- Naturais e inteiros',
          '- Racionais e irracionais',
          '',
          '## Funções afins',
          'Uma função afim tem a forma f(x) = ax + b.',
          'O gráfico é uma reta.',
        ].join('\n'),
      ),
    );
    expect(preview.sections).toEqual([
      {
        title: 'Conjuntos numéricos',
        items: ['Naturais e inteiros', 'Racionais e irracionais'],
      },
      {
        title: 'Funções afins',
        items: [
          'Uma função afim tem a forma f(x) = ax + b.',
          'O gráfico é uma reta.',
        ],
      },
    ]);
  });

  it('junta a frase que o PDF quebrou em duas linhas e ignora célula solta de tabela', () => {
    const plain = (text: string) => ({ text, level: null });
    const preview = buildPreview([
      plain('1. Visão geral'),
      plain('O plano foi construído a partir do diagnóstico e do tempo'),
      plain('disponível para cada matéria.'),
      plain('Matéria'),
      plain('30'),
      plain('Recup.'),
      plain('Conhecimentos Específicos de TI'),
    ]);
    expect(preview.sections).toEqual([
      {
        title: 'Visão geral',
        items: [
          'O plano foi construído a partir do diagnóstico e do tempo disponível para cada matéria.',
          'Conhecimentos Específicos de TI',
        ],
      },
    ]);
  });

  it('texto antes do primeiro título vira seção sem título; limita pontos e tamanho', () => {
    const preview = buildPreview(
      textOutline(
        [
          'Apostila de revisão para a prova.',
          '# Matrizes',
          ...Array.from(
            { length: 9 },
            (_, i) => `- Propriedade número ${i + 1} das matrizes`,
          ),
          `- ${'palavra '.repeat(60)}`,
        ].join('\n'),
      ),
    );
    expect(preview.sections[0]).toEqual({
      title: null,
      items: ['Apostila de revisão para a prova.'],
    });
    expect(preview.sections[1]!.items).toHaveLength(PREVIEW_MAX_ITEMS);
  });

  it('corta ponto longo demais', () => {
    const preview = buildPreview(
      textOutline(`# Tema\n- ${'palavra '.repeat(60)}`),
    );
    const item = preview.sections[0]!.items[0]!;
    expect(item.length).toBeLessThanOrEqual(PREVIEW_ITEM_CHARS + 1);
    expect(item.endsWith('…')).toBe(true);
  });

  it('arquivo sem texto dá prévia vazia', () => {
    expect(buildPreview([])).toEqual({ sections: [] });
  });
});
