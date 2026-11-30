import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { KnowledgeRepository } from '../../core/ports/knowledge-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import {
  KnowledgeDocumentService,
  type UploadedKnowledgeDocument,
} from './knowledge-document.service.js';

function account(role: AuthAccount['role'], id = 'actor'): AuthAccount {
  return { id, role } as AuthAccount;
}

const file: UploadedKnowledgeDocument = {
  originalname: 'pesquisa-paulo.md',
  mimetype: 'text/markdown',
  size: 54,
  buffer: Buffer.from('# Frações\n\nFrações representam partes de um todo.'),
};

const metadata = {
  title: 'Pesquisa de conteúdos do Paulo',
  authority: 'ACADEMIC',
  researcher: 'Paulo',
};

describe('KnowledgeDocumentService', () => {
  it('armazena o original e submete chunks em REVIEW', async () => {
    const submit = vi
      .fn()
      .mockResolvedValue({ id: 'import', status: 'REVIEW' });
    const put = vi.fn();
    const service = new KnowledgeDocumentService(
      { submit } as unknown as KnowledgeRepository,
      { put, remove: vi.fn() } as unknown as ObjectStorage,
    );

    await expect(
      service.submit(account('REVIEWER'), file, metadata),
    ).resolves.toEqual({ id: 'import', status: 'REVIEW' });
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^knowledge-imports\/.+\/pesquisa-paulo\.md$/),
      file.buffer,
      'text/markdown',
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: 'text/markdown',
        chunks: ['# Frações\n\nFrações representam partes de um todo.'],
      }),
    );
  });

  it('rejeita estudante antes de gravar arquivo ou banco', async () => {
    const submit = vi.fn();
    const put = vi.fn();
    const service = new KnowledgeDocumentService(
      { submit } as unknown as KnowledgeRepository,
      { put, remove: vi.fn() } as unknown as ObjectStorage,
    );

    await expect(
      service.submit(account('STUDENT'), file, metadata),
    ).rejects.toThrow('reviewer or admin role is required');
    expect(put).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('remove o objeto quando a transação do banco falha', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const service = new KnowledgeDocumentService(
      {
        submit: vi.fn().mockRejectedValue(new Error('database failed')),
      } as unknown as KnowledgeRepository,
      { put: vi.fn(), remove } as unknown as ObjectStorage,
    );

    await expect(
      service.submit(account('ADMIN'), file, metadata),
    ).rejects.toThrow('database failed');
    expect(remove).toHaveBeenCalledOnce();
  });

  it('exige revisão independente para publicar no RAG', async () => {
    const review = vi.fn();
    const repository = {
      findForReview: vi.fn().mockResolvedValue({
        id: 'import',
        submittedBy: 'same',
        status: 'REVIEW',
      }),
      review,
    } as unknown as KnowledgeRepository;
    const service = new KnowledgeDocumentService(repository, null);

    await expect(
      service.review(account('REVIEWER', 'same'), 'import', {
        decision: 'APPROVED',
        notes: 'Aprovar a própria submissão.',
      }),
    ).rejects.toThrow('own catalog import');
    expect(review).not.toHaveBeenCalled();
  });
});
