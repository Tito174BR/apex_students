import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  Flashcard,
  FlashcardCounts,
  FlashcardRepository,
} from '../../core/ports/flashcard-repository.js';
import { FlashcardsService } from './flashcards.service.js';

const account = (plan: AuthAccount['plan']) =>
  ({
    id: '00000000-0000-4000-8000-000000000001',
    role: 'STUDENT',
    plan,
  }) as AuthAccount;

const card = (overrides: Partial<Flashcard> = {}): Flashcard => ({
  id: 'c1',
  front: 'f',
  back: 'b',
  topicId: null,
  discipline: null,
  box: 0,
  reviews: 0,
  lapses: 0,
  dueAt: '2026-10-24T12:00:00.000Z',
  lastReviewedAt: null,
  createdAt: '2026-10-24T12:00:00.000Z',
  ...overrides,
});

function repository(
  counts: FlashcardCounts,
  overrides: Partial<FlashcardRepository> = {},
) {
  return {
    list: vi.fn().mockResolvedValue([card()]),
    counts: vi.fn().mockResolvedValue(counts),
    // imita o Postgres: decide com a contagem atual e só então cria
    create: vi.fn(async (_u, _r, _input, decide) =>
      decide(counts).ok ? { card: card() } : { blocked: counts },
    ),
    update: vi.fn().mockResolvedValue(card()),
    remove: vi.fn().mockResolvedValue(true),
    review: vi.fn(async (_u, _r, _id, next, now) =>
      card({
        ...next({ box: 0, reviews: 0, lapses: 0, dueAt: now }),
        dueAt: now.toISOString(),
      } as never),
    ),
    ...overrides,
  } satisfies FlashcardRepository;
}

describe('FlashcardsService', () => {
  it('lista cartões e informa o saldo diário do plano', async () => {
    const service = new FlashcardsService(
      repository({ total: 7, due: 3, createdToday: 2 }),
    );
    const { summary } = await service.list(account('free'), true);
    expect(summary).toEqual({
      total: 7,
      due: 3,
      createdToday: 2,
      limitPerDay: 5,
      remainingToday: 3,
    });
  });

  it('cria cartão enquanto há saldo no dia', async () => {
    const repo = repository({ total: 0, due: 0, createdToday: 4 });
    const result = await new FlashcardsService(repo).create(account('free'), {
      front: 'Pergunta',
      back: 'Resposta',
    });
    expect(result.card.id).toBe('c1');
    expect(repo.create).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'STUDENT',
      expect.objectContaining({ front: 'Pergunta', back: 'Resposta' }),
      expect.any(Function),
      expect.objectContaining({ box: 0 }),
    );
  });

  it('o 6º cartão do dia no Gratuito responde 429 e o Pro ainda cria', async () => {
    const counts = { total: 5, due: 0, createdToday: 5 };
    await expect(
      new FlashcardsService(repository(counts)).create(account('free'), {
        front: 'a',
        back: 'b',
      }),
    ).rejects.toMatchObject({
      status: 429,
      response: { code: 'FLASHCARD_DAILY_LIMIT' },
    });
    await expect(
      new FlashcardsService(repository(counts)).create(account('pro'), {
        front: 'a',
        back: 'b',
      }),
    ).resolves.toHaveProperty('card');
  });

  it('cada plano tem seu limite: 5, 10 e 20', async () => {
    const attempt = (plan: AuthAccount['plan'], createdToday: number) =>
      new FlashcardsService(
        repository({ total: 1, due: 0, createdToday }),
      ).create(account(plan), { front: 'a', back: 'b' });
    await expect(attempt('free', 4)).resolves.toBeDefined();
    await expect(attempt('free', 5)).rejects.toBeDefined();
    await expect(attempt('pro', 9)).resolves.toBeDefined();
    await expect(attempt('pro', 10)).rejects.toBeDefined();
    await expect(attempt('apex', 19)).resolves.toBeDefined();
    await expect(attempt('apex', 20)).rejects.toBeDefined();
  });

  it('o teto de cartões guardados responde com outro código', async () => {
    await expect(
      new FlashcardsService(
        repository({ total: 1_000, due: 0, createdToday: 0 }),
      ).create(account('apex'), { front: 'a', back: 'b' }),
    ).rejects.toMatchObject({ response: { code: 'FLASHCARD_TOTAL_LIMIT' } });
  });

  it('valida o conteúdo antes de tocar no banco', async () => {
    const repo = repository({ total: 0, due: 0, createdToday: 0 });
    await expect(
      new FlashcardsService(repo).create(account('free'), {
        front: '',
        back: 'b',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('revisão usa a regra do Core e rejeita avaliação inválida', async () => {
    const repo = repository({ total: 1, due: 1, createdToday: 0 });
    const service = new FlashcardsService(repo);
    const reviewed = await service.review(account('free'), 'c1', 'GOOD');
    expect(reviewed.box).toBe(1);
    await expect(
      service.review(account('free'), 'c1', 'TALVEZ'),
    ).rejects.toMatchObject({
      status: 400,
    });
  });

  it('cartão de outra conta ou inexistente responde 404', async () => {
    const repo = repository(
      { total: 0, due: 0, createdToday: 0 },
      {
        update: vi.fn().mockResolvedValue(null),
        remove: vi.fn().mockResolvedValue(false),
        review: vi.fn().mockResolvedValue(null),
      },
    );
    const service = new FlashcardsService(repo);
    await expect(
      service.update(account('free'), 'x', { front: 'a', back: 'b' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.remove(account('free'), 'x')).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      service.review(account('free'), 'x', 'GOOD'),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('sem banco responde 503', async () => {
    await expect(
      new FlashcardsService(null).list(account('free'), false),
    ).rejects.toMatchObject({
      status: 503,
    });
  });
});
