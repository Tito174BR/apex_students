import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import type { QuestionHeartsRepository } from '../../core/ports/question-hearts-repository.js';
import { heartsStatus } from '../../core/subscription/question-hearts.js';
import { HeartsEmptyException } from '../ai/question-hearts.service.js';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import { LearningAssistService } from './learning-assist.service.js';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { QuestionHeartsService } from '../ai/question-hearts.service.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
  plan: 'free',
} as AuthAccount;
import { DiagnosticQuestionService } from './diagnostic-question.service.js';
import { LearningController } from './learning.controller.js';
import { PersonalStudyMaterialService } from './personal-study-material.service.js';
import {
  StudyTimeExceededException,
  StudyTimeService,
} from './study-time.service.js';

const topic = {
  id: 'matematica:regra-de-tres',
  topic: 'Regra de três',
  discipline: 'Matemática',
};

const noPersonal = new PersonalStudyMaterialService(null, null, null, null);

function controllerWith(
  chat: AiProvider['chat'],
  personal: PersonalStudyMaterialService = noPersonal,
  studyTime: StudyTimeService = new StudyTimeService(null),
) {
  const provider: AiProvider = {
    health: () => Promise.resolve(true),
    listModels: () => Promise.resolve([]),
    chat,
  };
  return new LearningController(
    new LearningAssistService(provider, null),
    new DiagnosticQuestionService(provider),
    new AiUsageService(null),
    new QuestionHeartsService(null),
    personal,
    studyTime,
  );
}

const controller = controllerWith(() => Promise.reject(new Error('offline')));

describe('POST learning/session-plan', () => {
  it('monta o roteiro da sessão', () => {
    const plan = controller.sessionPlan({
      topic,
      completedSessions: 0,
      dueReviews: 0,
    });
    expect(plan.steps[0]?.kind).toBe('GUIDED_STUDY');
  });

  it('rejeita assunto e dados inválidos', () => {
    expect(() => controller.sessionPlan({ topic: { id: 'a' } })).toThrow(
      BadRequestException,
    );
    expect(() =>
      controller.sessionPlan({
        topic,
        completedSessions: 'muitas',
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.sessionPlan({
        topic,
        entry: 'SUPER_ADVANCED',
      }),
    ).toThrow(BadRequestException);
  });
});

describe('POST learning/session-outcome', () => {
  const outcome = {
    topicId: topic.id,
    completedAt: '2026-10-09T12:00:00.000Z',
    correct: 4,
    total: 5,
    confidence: 3,
  };

  it('calcula o progresso a partir do anterior', () => {
    const first = controller.sessionOutcome({ previous: null, outcome });
    const second = controller.sessionOutcome({ previous: first, outcome });
    expect(second.sessions).toBe(2);
    expect(second.reviewStage).toBe(2);
  });

  it('rejeita resultado ou progresso malformados', () => {
    expect(() =>
      controller.sessionOutcome({ outcome: { ...outcome, confidence: 9 } }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.sessionOutcome({ outcome: { ...outcome, correct: 6 } }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.sessionOutcome({ previous: { topicId: 1 }, outcome }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.sessionOutcome({
        outcome: { ...outcome, guessed: outcome.correct + 1 },
      }),
    ).toThrow(BadRequestException);
  });
});

describe('POST learning/diagnostic', () => {
  it('calcula o posicionamento no core', () => {
    expect(
      controller.diagnosticPlacement({
        kind: 'ANSWERED',
        answers: [
          {
            difficulty: 1,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
          {
            difficulty: 2,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
          {
            difficulty: 3,
            outcome: 'CORRECT',
            guessed: false,
            source: 'REAL_EXAM',
          },
        ],
      }),
    ).toMatchObject({ entry: 'ADVANCED', reliability: 'NORMAL' });
  });

  it('rejeita diagnóstico malformado', () => {
    expect(() =>
      controller.diagnosticPlacement({ kind: 'ANSWERED', answers: [] }),
    ).toThrow(BadRequestException);
  });

  it('devolve questões estruturadas e traduz saída inválida em 502', async () => {
    const questions = [1, 1, 2, 2, 3].map((difficulty, index) => ({
      prompt: `Questão ${index}`,
      options: ['A', 'B', 'C', 'D'].map((key) => ({
        key,
        text: `${key}-${index}`,
      })),
      correctKey: 'A',
      difficulty,
      explanation: `Explicação ${index}`,
    }));
    const online = controllerWith(() =>
      Promise.resolve({
        model: 'qwen',
        content: JSON.stringify({ questions }),
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }),
    );
    const result = await online.diagnosticQuestions(account, { topic });
    expect(result.questions).toHaveLength(5);
    expect(result.questions[0]).toMatchObject({
      source: 'AI_UNREVIEWED',
      difficulty: 1,
    });
    await expect(
      controller.diagnosticQuestions(account, { topic }),
    ).rejects.toThrow(BadGatewayException);
  });
});

describe('POST learning/path', () => {
  it('monta a trilha a partir do plano e do progresso', () => {
    const path = controller.path({
      topics: [{ ...topic, disciplineId: 'matematica' }],
      progress: [],
      inProgressTopicIds: [],
      now: '2026-10-10T12:00:00.000Z',
    });
    expect(path.units[0]?.nodes[0]?.state).toBe('NEXT');
  });

  it('rejeita plano malformado', () => {
    expect(() =>
      controller.path({ topics: [topic], now: '2026-10-10T12:00:00.000Z' }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.path({ topics: [{ ...topic, disciplineId: 'm' }] }),
    ).toThrow(BadRequestException);
  });
});

describe('POST learning/progress-summary', () => {
  const record = {
    topicId: topic.id,
    disciplineId: 'matematica',
    discipline: 'Matemática',
    completedAt: '2026-10-10T12:00:00.000Z',
    minutes: 40,
    correct: 3,
    total: 4,
  };

  it('resume o histórico', () => {
    const summary = controller.progressSummary({
      history: [record],
      progress: [],
      now: '2026-10-10T15:00:00.000Z',
      timezoneOffsetMinutes: -180,
      days: 7,
    });
    expect(summary.totalMinutes).toBe(40);
    expect(summary.daily).toHaveLength(7);
    expect(summary.currentStreak).toBe(1);
  });

  it('rejeita histórico ou fuso inválidos', () => {
    expect(() =>
      controller.progressSummary({
        history: [{ ...record, minutes: '40' }],
        now: '2026-10-10T15:00:00.000Z',
        timezoneOffsetMinutes: 0,
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.progressSummary({
        history: [],
        now: '2026-10-10T15:00:00.000Z',
        timezoneOffsetMinutes: 5000,
      }),
    ).toThrow(BadRequestException);
  });
});

describe('POST learning/assist', () => {
  it('devolve o material gerado pela IA', async () => {
    const online = controllerWith(() =>
      Promise.resolve({
        model: 'm',
        content: 'Conceito: ...',
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }),
    );
    await expect(
      online.assist(account, 'sid', {
        kind: 'THEORY',
        topic: 'Regra de três',
        discipline: 'Matemática',
      }),
    ).resolves.toMatchObject({
      content: 'Conceito: ...',
      sources: [],
      quota: { allowed: true },
    });
  });

  it('valida o pedido e traduz indisponibilidade da IA em 502', async () => {
    await expect(
      controller.assist(account, 'sid', {
        kind: 'POEMA',
        topic: 'a',
        discipline: 'b',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.assist(account, 'sid', {
        kind: 'QUESTIONS',
        topic: 'a',
        discipline: 'b',
      }),
    ).rejects.toThrow(BadGatewayException);
  });
});

describe('POST learning/assist com assunto pessoal (BR-PERSONAL-007)', () => {
  const id = '00000000-0000-4000-8000-0000000000bb';
  const chat = vi.fn(
    async (_request: { messages: { role: string; content: string }[] }) => ({
      model: 'm',
      content: 'Conceito: ...',
      finishReason: 'stop' as const,
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    }),
  );

  it('título e material vêm do servidor, não do corpo', async () => {
    const context = vi.fn().mockResolvedValue({
      title: 'Recuperação ativa',
      source: 'DOCUMENT',
      excerpts: [
        { title: 'Trecho 1 do documento', body: 'Escreva o que lembra.' },
      ],
    });
    const ctrl = controllerWith(chat, {
      context,
    } as unknown as PersonalStudyMaterialService);
    await ctrl.assist(account, 'sid', {
      kind: 'THEORY',
      topic: 'texto do cliente',
      discipline: 'qualquer',
      topicId: `personal:${id}`,
    });
    expect(context).toHaveBeenCalledWith(account, 'sid', id, 'THEORY');
    const [system, user] = chat.mock.calls.at(-1)![0].messages;
    expect(user!.content).toContain('Assunto: Recuperação ativa');
    expect(user!.content).not.toContain('texto do cliente');
    expect(system!.content).toContain('Escreva o que lembra.');
  });

  it('assunto de outra conta dá 404 sem gastar cota; id malformado dá 400', async () => {
    const context = vi.fn().mockResolvedValue(null);
    const ctrl = controllerWith(chat, {
      context,
    } as unknown as PersonalStudyMaterialService);
    await expect(
      ctrl.assist(account, 'sid', {
        kind: 'THEORY',
        topic: 'a',
        discipline: 'b',
        topicId: `personal:${id}`,
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      ctrl.assist(account, 'sid', {
        kind: 'THEORY',
        topic: 'a',
        discipline: 'b',
        topicId: 'personal:nao-e-uuid',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('tempo de estudo esgotado (BR-STUDY-011)', () => {
  it('assist responde 429 STUDY_TIME_LIMIT sem chamar a IA', async () => {
    const chat = vi.fn();
    const blocked = {
      assertCanStudy: vi.fn().mockRejectedValue(
        new StudyTimeExceededException({
          limitSeconds: 5400,
          usedSeconds: 5400,
          remainingSeconds: 0,
          blocked: true,
          rechargeAt: '2026-11-12T15:00:00.000Z',
        }),
      ),
    } as unknown as StudyTimeService;
    const ctrl = controllerWith(chat, noPersonal, blocked);
    await expect(
      ctrl.assist(account, 'sid', {
        kind: 'THEORY',
        topic: 'a',
        discipline: 'b',
      }),
    ).rejects.toMatchObject({ status: 429 });
    expect(chat).not.toHaveBeenCalled();
  });
});

describe('corações das questões geradas por IA', () => {
  const now = new Date();
  const full = heartsStatus('free', null, now);
  const empty = heartsStatus('free', { hearts: 0, updatedAt: now }, now);

  function withHearts(
    chat: AiProvider['chat'],
    repository: QuestionHeartsRepository,
  ) {
    const provider: AiProvider = {
      health: () => Promise.resolve(true),
      listModels: () => Promise.resolve([]),
      chat,
    };
    return new LearningController(
      new LearningAssistService(provider, null),
      new DiagnosticQuestionService(provider),
      new AiUsageService(null),
      new QuestionHeartsService(repository),
      noPersonal,
      new StudyTimeService(null),
    );
  }

  const answer = () =>
    Promise.resolve({
      model: 'qwen',
      content: 'Conceito: ...',
      finishReason: 'stop',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    });

  it('gerar questões gasta um coração; teoria e exemplos não gastam', async () => {
    const repository = {
      status: vi.fn().mockResolvedValue(full),
      spend: vi.fn().mockResolvedValue({ ok: true, status: full }),
      refund: vi.fn(),
    } satisfies QuestionHeartsRepository;
    const ctrl = withHearts(answer, repository);

    const questions = await ctrl.assist(account, 'sid', {
      kind: 'QUESTIONS',
      topic: 'a',
      discipline: 'b',
    });
    expect(repository.spend).toHaveBeenCalledTimes(1);
    expect(questions).toHaveProperty('hearts');

    const theory = await ctrl.assist(account, 'sid', {
      kind: 'THEORY',
      topic: 'a',
      discipline: 'b',
    });
    await ctrl.assist(account, 'sid', {
      kind: 'EXAMPLES',
      topic: 'a',
      discipline: 'b',
    });
    expect(repository.spend).toHaveBeenCalledTimes(1);
    expect(theory).not.toHaveProperty('hearts');
  });

  it('sem corações não chama a IA e responde 429', async () => {
    const chat = vi.fn();
    const repository = {
      status: vi.fn(),
      spend: vi.fn().mockResolvedValue({ ok: false, status: empty }),
      refund: vi.fn(),
    } satisfies QuestionHeartsRepository;
    const ctrl = withHearts(chat, repository);

    await expect(
      ctrl.assist(account, 'sid', {
        kind: 'QUESTIONS',
        topic: 'a',
        discipline: 'b',
      }),
    ).rejects.toBeInstanceOf(HeartsEmptyException);
    await expect(
      ctrl.diagnosticQuestions(account, { topic }),
    ).rejects.toBeInstanceOf(HeartsEmptyException);
    expect(chat).not.toHaveBeenCalled();
  });

  it('devolve o coração quando a geração falha', async () => {
    const repository = {
      status: vi.fn().mockResolvedValue(full),
      spend: vi.fn().mockResolvedValue({ ok: true, status: full }),
      refund: vi.fn().mockResolvedValue(full),
    } satisfies QuestionHeartsRepository;
    const ctrl = withHearts(
      () => Promise.reject(new Error('offline')),
      repository,
    );

    await expect(
      ctrl.assist(account, 'sid', {
        kind: 'QUESTIONS',
        topic: 'a',
        discipline: 'b',
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    await expect(
      ctrl.diagnosticQuestions(account, { topic }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(repository.refund).toHaveBeenCalledTimes(2);
  });
});
