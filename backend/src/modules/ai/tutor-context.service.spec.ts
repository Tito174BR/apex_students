import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { TutorContextService } from './tutor-context.service.js';

const account = {
  id: 'u1',
  role: 'STUDENT',
  name: 'Ana Lima',
  plan: 'free',
} as unknown as AuthAccount;
const now = new Date('2026-11-12T15:00:00Z');

const path = {
  units: [
    {
      disciplineId: 'bio',
      discipline: 'Biologia',
      studied: 1,
      nodes: [
        {
          topicId: 'bio:mitose',
          topic: 'Mitose',
          state: 'REVIEW_DUE',
          mastery: 0.4,
          reviewStage: 2,
          nextReviewAt: '2026-11-10T00:00:00Z',
        },
        {
          topicId: 'bio:meiose',
          topic: 'Meiose',
          state: 'NEXT',
          mastery: 0,
          reviewStage: 0,
          nextReviewAt: null,
        },
      ],
    },
  ],
  total: 2,
  studied: 1,
  mastered: 0,
  dueReviews: 1,
  nextTopicId: 'bio:mitose',
};

const summary = {
  totalMinutes: 90,
  sessions: 3,
  questions: 10,
  accuracy: 0.7,
  currentStreak: 2,
  bestStreak: 4,
  activeDays: 3,
  daily: [],
  byDiscipline: [
    { disciplineId: 'bio', discipline: 'Biologia', mastery: 0.4, topics: 1 },
    { disciplineId: 'mat', discipline: 'Matemática', mastery: 0.8, topics: 2 },
    { disciplineId: 'his', discipline: 'História', mastery: 0.2, topics: 1 },
  ],
  statusCounts: { NOT_STARTED: 0, LEARNING: 2, REVIEWING: 1, MASTERED: 1 },
};

describe('TutorContextService', () => {
  it('monta estudante, assunto, progresso, trilha, tela e data a partir do servidor', async () => {
    const service = new TutorContextService(
      { find: vi.fn().mockResolvedValue(null) },
      {
        summary: vi.fn().mockResolvedValue(summary),
        path: vi.fn().mockResolvedValue(path),
      },
    );
    const blocks = await service.blocks(account, {
      page: 'trail',
      topicId: 'bio:mitose',
      now,
    });
    expect(blocks.map((block) => block.id)).toEqual([
      'estudante',
      'assunto',
      'progresso',
      'trilha',
      'pagina',
      'hoje',
    ]);
    const text = (id: string) => blocks.find((block) => block.id === id)!.body;
    expect(text('assunto')).toContain(
      'Mitose (Biologia): revisão pendente, domínio 40%',
    );
    expect(text('progresso')).toContain('Acerto nas questões: 70%.');
    expect(text('progresso')).toContain(
      'Mais forte em: Matemática (80%), Biologia (40%).',
    );
    expect(text('progresso')).toContain(
      'Precisa reforçar: História (20%), Biologia (40%).',
    );
    expect(text('trilha')).toContain(
      'Próximo passo sugerido: Mitose (Biologia), revisão pendente.',
    );
    expect(text('trilha')).toContain('Revisões vencidas: Mitose.');
    expect(text('hoje')).toContain('12 de novembro de 2026');
  });

  it('fonte que falha fica de fora e as outras seguem', async () => {
    const service = new TutorContextService(
      { find: vi.fn().mockRejectedValue(new Error('db fora')) },
      {
        summary: vi.fn().mockRejectedValue(new Error('sem objetivo')),
        path: vi.fn().mockRejectedValue(new Error('sem objetivo')),
      },
    );
    const blocks = await service.blocks(account, { page: 'desconhecida', now });
    expect(blocks.map((block) => block.id)).toEqual(['estudante', 'hoje']);
  });
});
