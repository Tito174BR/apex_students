import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { CatalogImportRepository } from '../../core/ports/catalog-import-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import {
  ContentImportError,
  ContentImportService,
} from './content-import.service.js';

const proposal = {
  provenance: 'HUMAN_RESEARCH',
  researcher: 'Paulo',
  source: {
    url: 'https://example.edu/programa',
    title: 'Programa publicado',
    authority: 'INSTITUTIONAL',
  },
  program: {
    code: 'BASE_LIVRE',
    name: 'Base livre',
    goal: 'livre',
    isDefault: true,
  },
  subjects: [
    {
      code: 'MAT',
      name: 'Matemática',
      topics: [{ code: 'ALG', name: 'Álgebra' }],
    },
  ],
};

function account(role: AuthAccount['role'], id = 'actor'): AuthAccount {
  return { id, role } as AuthAccount;
}

describe('ContentImportService', () => {
  it('stores human research in REVIEW without publishing it', async () => {
    const submit = vi
      .fn()
      .mockResolvedValue({ id: 'import', status: 'REVIEW' });
    const put = vi.fn();
    const storage = {
      put,
      remove: vi.fn().mockResolvedValue(undefined),
    } as unknown as ObjectStorage;
    const service = new ContentImportService(
      { submit } as unknown as CatalogImportRepository,
      storage,
    );

    await expect(
      service.submit(account('REVIEWER'), proposal),
    ).resolves.toEqual(expect.objectContaining({ status: 'REVIEW' }));
    expect(put).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        proposal: expect.objectContaining({ provenance: 'HUMAN_RESEARCH' }),
      }),
    );
  });

  it('reenvio de proposta já na fila apaga o arquivo novo do storage', async () => {
    const submit = vi
      .fn()
      .mockImplementation((input: { id: string }) =>
        Promise.resolve({ id: input.id, status: 'REVIEW' }),
      )
      .mockResolvedValueOnce({ id: 'existing', status: 'REVIEW' });
    const remove = vi.fn().mockResolvedValue(undefined);
    const service = new ContentImportService(
      { submit } as unknown as CatalogImportRepository,
      { put: vi.fn(), remove } as unknown as ObjectStorage,
    );

    await expect(
      service.submit(account('REVIEWER'), proposal),
    ).resolves.toEqual({
      id: 'existing',
      status: 'REVIEW',
    });
    const key = (submit.mock.calls[0]?.[0] as { storageKey: string })
      .storageKey;
    expect(remove).toHaveBeenCalledWith(key);

    remove.mockClear();
    await service.submit(account('REVIEWER'), proposal);
    expect(remove).not.toHaveBeenCalled();
  });

  it('requires an independent reviewer and ignores client-side authority', async () => {
    const review = vi.fn();
    const repository = {
      findForReview: vi.fn().mockResolvedValue({
        id: 'import',
        submittedBy: 'same',
        status: 'REVIEW',
        proposal,
      }),
      review,
    } as unknown as CatalogImportRepository;
    const service = new ContentImportService(repository, null);

    await expect(
      service.review(account('REVIEWER', 'same'), 'import', {
        decision: 'APPROVED',
        notes: 'Eu mesmo aprovei.',
      }),
    ).rejects.toThrow('own catalog import');
    expect(review).not.toHaveBeenCalled();
  });

  it('rejects students before accessing the review repository', async () => {
    const findForReview = vi.fn();
    const repository = {
      findForReview,
    } as unknown as CatalogImportRepository;
    const service = new ContentImportService(repository, null);

    await expect(
      service.review(account('STUDENT'), 'import', {
        decision: 'APPROVED',
        notes: 'Tentativa indevida.',
      }),
    ).rejects.toBeInstanceOf(ContentImportError);
    expect(findForReview).not.toHaveBeenCalled();
  });
});
