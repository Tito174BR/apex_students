import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { FeedbackRepository } from '../../core/ports/feedback-repository.js';
import { FeedbackService } from './feedback.service.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
} as AuthAccount;

describe('FeedbackService', () => {
  it('valida, grava com o navegador e devolve o id', async () => {
    const create = vi
      .fn()
      .mockResolvedValue({ id: 'f1', createdAt: '2026-10-24T10:00:00.000Z' });
    const service = new FeedbackService({
      create,
    } satisfies FeedbackRepository);
    await expect(
      service.submit(
        account,
        { category: 'bug', message: 'A tela travou', page: '/flashcards?x=1' },
        'Mozilla/5.0',
      ),
    ).resolves.toEqual({ ok: true, id: 'f1' });
    expect(create).toHaveBeenCalledWith(
      account.id,
      'STUDENT',
      { category: 'bug', message: 'A tela travou', page: '/flashcards' },
      'Mozilla/5.0',
    );
  });

  it('rejeita feedback inválido sem tocar no banco', async () => {
    const create = vi.fn();
    const service = new FeedbackService({ create });
    await expect(
      service.submit(account, { category: 'x', message: 'oi' }, null),
    ).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });

  it('sem banco responde 503', async () => {
    await expect(
      new FeedbackService(null).submit(
        account,
        { category: 'bug', message: 'mensagem ok' },
        null,
      ),
    ).rejects.toMatchObject({ status: 503 });
  });
});
