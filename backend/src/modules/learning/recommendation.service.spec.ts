import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { RecommendationRepository } from '../../core/ports/recommendation-repository.js';
import { RecommendationService } from './recommendation.service.js';

const account = { id: 'u1', role: 'STUDENT' } as AuthAccount;
const SUBJECT = '00000000-0000-4000-8000-0000000000a1';
const TOPIC = '00000000-0000-4000-8000-0000000000b1';
const ref = `${SUBJECT}:${TOPIC}`;

function setup(
  options: { claim?: boolean; search?: () => Promise<unknown> } = {},
) {
  const repository = {
    approved: vi.fn(async () => [
      {
        id: 'r1',
        topicId: TOPIC,
        kind: 'VIDEO',
        url: 'https://youtu.be/a',
        title: 'Aula',
        status: 'APPROVED',
        foundAt: 'x',
      },
    ]),
    claimSearch: vi.fn(async () => options.claim ?? true),
    addPending: vi.fn(async (_t: string, items: unknown[]) => items.length),
    forReview: vi.fn(async () => []),
    review: vi.fn(async () => ({ id: 'r1' })),
  } as unknown as RecommendationRepository & {
    claimSearch: ReturnType<typeof vi.fn>;
    addPending: ReturnType<typeof vi.fn>;
    review: ReturnType<typeof vi.fn>;
  };
  const catalog = {
    catalogTopic: vi.fn(async (_u: string, _r: string, s: string, t: string) =>
      s === SUBJECT && t === TOPIC
        ? { topic: 'Regra de três', discipline: 'Matemática' }
        : null,
    ),
  };
  const search = vi.fn(
    options.search ??
      (async (query: string) =>
        query.includes('youtube')
          ? [
              {
                title: 'Aula 1',
                url: 'https://www.youtube.com/watch?v=1',
                text: '',
              },
              {
                title: 'Repetida',
                url: 'https://www.youtube.com/watch?v=1#x',
                text: '',
              },
              { title: 'Interno', url: 'http://10.0.0.1/x', text: '' },
            ]
          : [{ title: '', url: 'https://www.instagram.com/prof/', text: '' }]),
  );
  const tasks: Promise<void>[] = [];
  const service = new RecommendationService(
    repository,
    catalog,
    { search } as never,
    (task) => void tasks.push(task()),
  );
  return { service, repository, catalog, search, tasks };
}

describe('RecommendationService (BR-RECO-001)', () => {
  it('recusa assunto fora do formato ou do catálogo antes de ler ou buscar', async () => {
    const { service, repository, search } = setup();
    await expect(service.forTopic(account, 'personal:x')).rejects.toMatchObject(
      {
        status: 400,
      },
    );
    await expect(
      service.forTopic(account, `${SUBJECT}:${SUBJECT}`),
    ).rejects.toMatchObject({ status: 404 });
    expect(repository.approved).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });

  it('devolve só o aprovado e busca na web com o nome do catálogo, sem repetir nem aceitar link inválido', async () => {
    const { service, repository, search, tasks } = setup();
    await expect(service.forTopic(account, ref)).resolves.toEqual({
      items: [
        { id: 'r1', kind: 'VIDEO', url: 'https://youtu.be/a', title: 'Aula' },
      ],
    });
    await Promise.all(tasks);
    expect(repository.claimSearch).toHaveBeenCalledWith(TOPIC, 3, 30);
    expect(search.mock.calls[0]![0]).toContain('Regra de três Matemática');
    expect(repository.addPending).toHaveBeenCalledWith(TOPIC, [
      {
        kind: 'VIDEO',
        url: 'https://www.youtube.com/watch?v=1',
        title: 'Aula 1',
      },
      {
        kind: 'INSTAGRAM',
        url: 'https://www.instagram.com/prof/',
        title: 'www.instagram.com',
      },
    ]);
  });

  it('dentro da janela de 30 dias (ou sem teto de pesquisa) não busca', async () => {
    const { service, search, repository, tasks } = setup({ claim: false });
    await service.forTopic(account, ref);
    await Promise.all(tasks);
    expect(search).not.toHaveBeenCalled();
    expect(repository.addPending).not.toHaveBeenCalled();
  });

  it('falha do provedor de busca não derruba a resposta nem rejeita em segundo plano', async () => {
    const { service, tasks, repository } = setup({
      search: async () => {
        throw new Error('429');
      },
    });
    await expect(service.forTopic(account, ref)).resolves.toBeDefined();
    await expect(Promise.all(tasks)).resolves.toBeDefined();
    expect(repository.addPending).toHaveBeenCalledWith(TOPIC, []);
  });

  it('revisão exige status válido e motivo, e devolve 404 se não existe', async () => {
    const { service, repository } = setup();
    const id = '00000000-0000-4000-8000-0000000000c1';
    await expect(
      service.review(account, id, { status: 'PENDING', reason: 'motivo ok' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.review(account, id, { status: 'APPROVED', reason: '' }),
    ).rejects.toMatchObject({ status: 400 });
    await service.review(account, id, {
      status: 'APPROVED',
      reason: 'Aula boa e gratuita.',
    });
    expect(repository.review).toHaveBeenCalledWith(
      'u1',
      id,
      'APPROVED',
      'Aula boa e gratuita.',
    );
    repository.review.mockResolvedValueOnce(null);
    await expect(
      service.review(account, id, {
        status: 'REJECTED',
        reason: 'Link quebrado agora.',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
