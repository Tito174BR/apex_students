import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AgentDocumentRepository } from '../../core/ports/agent-document-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { ApexRagClient } from '../../infrastructure/ai/apex-rag.client.js';
import { AgentAccountCleanup } from './agent-account-cleanup.js';

const account = { id: '00000000-0000-4000-8000-000000000001' } as AuthAccount;
const files = [
  {
    id: 'd1',
    organizationId: 'o1',
    organizationRole: 'OWNER',
    storageKey: 'k1',
    ragPartIds: [],
  },
  {
    id: 'd2',
    organizationId: 'o2',
    organizationRole: 'MEMBER',
    storageKey: 'k2',
    ragPartIds: ['d2', 'd2-parte-2'],
  },
];

function build(overrides: { remove?: ReturnType<typeof vi.fn> } = {}) {
  const documents = {
    listOwnedFiles: vi.fn().mockResolvedValue(files),
  } as unknown as AgentDocumentRepository;
  const storage = {
    remove: vi.fn().mockResolvedValue(undefined),
  } as unknown as ObjectStorage;
  const rag = { remove: overrides.remove ?? vi.fn().mockResolvedValue({}) };
  return {
    cleanup: new AgentAccountCleanup(
      documents,
      storage,
      rag as unknown as ApexRagClient,
    ),
    storage,
    rag,
  };
}

describe('AgentAccountCleanup', () => {
  it('apaga cada documento do RAG e do storage, com a identidade do papel na organização', async () => {
    const { cleanup, storage, rag } = build();
    await cleanup.beforeDelete(account);
    // d1 indexado antes das partes; d2 em duas partes (BR-CONTENT-009).
    expect(rag.remove).toHaveBeenCalledTimes(3);
    expect(rag.remove).toHaveBeenCalledWith(expect.anything(), 'd2-parte-2');
    expect(rag.remove).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: account.id,
        organizationId: 'o1',
        role: 'OWNER',
      }),
      'd1',
    );
    expect(storage.remove).toHaveBeenCalledWith('k1');
    expect(storage.remove).toHaveBeenCalledWith('k2');
  });

  it('se o RAG falhar, a exclusão é interrompida e o arquivo não é apagado do storage', async () => {
    const { cleanup, storage } = build({
      remove: vi.fn().mockRejectedValue(new Error('RAG fora')),
    });
    await expect(cleanup.beforeDelete(account)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('sem documentos não há o que fazer', async () => {
    const documents = {
      listOwnedFiles: vi.fn().mockResolvedValue([]),
    } as unknown as AgentDocumentRepository;
    const cleanup = new AgentAccountCleanup(documents, null, null);
    await expect(cleanup.beforeDelete(account)).resolves.toBeUndefined();
  });

  it('tem documentos mas o storage ou o RAG não está configurado: não exclui', async () => {
    const documents = {
      listOwnedFiles: vi.fn().mockResolvedValue(files),
    } as unknown as AgentDocumentRepository;
    await expect(
      new AgentAccountCleanup(documents, null, null).beforeDelete(account),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('sem banco (dev), segue em frente', async () => {
    await expect(
      new AgentAccountCleanup(null, null, null).beforeDelete(account),
    ).resolves.toBeUndefined();
  });
});
