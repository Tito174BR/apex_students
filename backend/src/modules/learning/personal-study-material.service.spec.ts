import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ContentImportRepository } from '../../core/ports/content-import-repository.js';
import type { OrganizationRepository } from '../../core/ports/organization-repository.js';
import type { PersonalTopicRepository } from '../../core/ports/personal-topic-repository.js';
import { PersonalStudyMaterialService } from './personal-study-material.service.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;
const membership = { id: 'org1', role: 'MEMBER' };

function setup(
  options: {
    topic?: Record<string, unknown> | null;
    importRecord?: Record<string, unknown> | null;
    member?: boolean;
    sources?: unknown[] | Error;
    sourceText?: string;
  } = {},
) {
  const topic =
    options.topic === undefined
      ? { id: 't1', title: 'Recuperação ativa', importId: 'i1', material: null }
      : options.topic;
  const retrieveFromDocument = vi.fn(async () => {
    if (options.sources instanceof Error) throw options.sources;
    return options.sources ?? [{ page: 3, text: 'Escreva o que <lembra>.' }];
  });
  const service = new PersonalStudyMaterialService(
    { get: vi.fn(async () => topic) } as unknown as PersonalTopicRepository,
    {
      find: vi.fn(async () =>
        options.importRecord === undefined
          ? { agentDocumentId: 'd1', agentOrganizationId: 'org1' }
          : options.importRecord,
      ),
      sourceText: vi.fn(async () => options.sourceText ?? null),
    } as unknown as ContentImportRepository,
    {
      findMembership: vi.fn(async () =>
        options.member === false ? null : membership,
      ),
    } as unknown as OrganizationRepository,
    { retrieveFromDocument },
  );
  return { service, retrieveFromDocument };
}

describe('PersonalStudyMaterialService (BR-PERSONAL-007)', () => {
  it('busca trechos do documento de origem, com a organização dele', async () => {
    const { service, retrieveFromDocument } = setup();
    await expect(
      service.context(account, 's1', 't1', 'QUESTIONS'),
    ).resolves.toEqual({
      title: 'Recuperação ativa',
      source: 'DOCUMENT',
      // `<`/`>` saem: o texto do aluno não fecha a delimitação do prompt.
      excerpts: [
        {
          title: 'Trecho 1 do documento, página 3',
          body: 'Escreva o que lembra .',
        },
      ],
    });
    expect(retrieveFromDocument).toHaveBeenCalledWith(
      account,
      membership,
      's1',
      'd1',
      'Recuperação ativa. QUESTIONS',
      4,
    );
  });

  it('documento e web juntos: trechos primeiro, web mais curta depois', async () => {
    const { service } = setup({
      topic: {
        id: 't1',
        title: 'Recuperação ativa',
        importId: 'i1',
        material: 'w'.repeat(5000),
      },
    });
    const context = await service.context(account, 's1', 't1', 'THEORY');
    expect(context?.source).toBe('DOCUMENT_AND_WEB');
    expect(context?.excerpts.map((e) => e.title)).toEqual([
      'Trecho 1 do documento, página 3',
      'Material da web',
    ]);
    expect(context?.excerpts[1]!.body).toHaveLength(2000);
  });

  it('sem documento usa o material da web gravado; sem nada, só o título', async () => {
    const web = setup({
      topic: {
        id: 't1',
        title: 'Genética',
        importId: null,
        material: 'Leis de Mendel.',
      },
    });
    await expect(
      web.service.context(account, 's1', 't1', 'THEORY'),
    ).resolves.toMatchObject({
      source: 'WEB',
      excerpts: [{ body: 'Leis de Mendel.' }],
    });
    expect(web.retrieveFromDocument).not.toHaveBeenCalled();

    const none = setup({
      topic: { id: 't1', title: 'Genética', importId: null, material: null },
    });
    await expect(
      none.service.context(account, 's1', 't1', 'THEORY'),
    ).resolves.toEqual({
      title: 'Genética',
      source: 'NONE',
      excerpts: [],
    });
  });

  it('fora da organização do documento ou RAG fora do ar: segue sem os trechos', async () => {
    const left = setup({ member: false });
    expect(
      (await left.service.context(account, 's1', 't1', 'THEORY'))?.source,
    ).toBe('NONE');
    expect(left.retrieveFromDocument).not.toHaveBeenCalled();

    const down = setup({ sources: new Error('RAG offline') });
    expect(
      (await down.service.context(account, 's1', 't1', 'THEORY'))?.source,
    ).toBe('NONE');
  });

  it('sem trechos do RAG, usa o texto guardado do arquivo (BR-IMPORT-001)', async () => {
    const { service } = setup({
      sources: [],
      sourceText:
        'Capa\nRecuperação ativa: escreva o que lembra antes de reler.\nOutra parte',
    });
    const context = await service.context(account, 's1', 't1', 'THEORY');
    expect(context?.source).toBe('DOCUMENT');
    expect(context?.excerpts[0]).toMatchObject({
      title: 'Trecho 1 do arquivo',
    });
    expect(context?.excerpts[0]!.body).toContain('escreva o que lembra');
  });

  it('assunto que não é da conta: null', async () => {
    const { service } = setup({ topic: null });
    await expect(
      service.context(account, 's1', 't1', 'THEORY'),
    ).resolves.toBeNull();
  });
});
