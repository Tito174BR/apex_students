import type { AiProvider } from '../../core/ports/ai-provider.js';
import { DiagnosticQuestionService } from './diagnostic-question.service.js';

const topic = {
  id: 'matematica:fracoes',
  topic: 'Frações',
  discipline: 'Matemática',
};

function payload(over: Record<string, unknown> = {}) {
  return JSON.stringify({
    questions: [1, 1, 2, 2, 3].map((difficulty, index) => ({
      prompt: `Questão ${index + 1}`,
      options: ['A', 'B', 'C', 'D'].map((key) => ({
        key,
        text: `${key}-${index}`,
      })),
      correctKey: 'A',
      difficulty,
      explanation: `Explicação ${index + 1}`,
      ...over,
    })),
  });
}

function serviceWith(contents: string[]) {
  let calls = 0;
  const provider: AiProvider = {
    health: () => Promise.resolve(true),
    listModels: () => Promise.resolve([]),
    chat: () =>
      Promise.resolve({
        model: 'qwen',
        content: contents[calls++] ?? contents.at(-1)!,
        finishReason: 'stop',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      }),
  };
  return {
    service: new DiagnosticQuestionService(provider),
    calls: () => calls,
  };
}

describe('DiagnosticQuestionService', () => {
  it('valida e marca toda questão gerada como AI_UNREVIEWED', async () => {
    const { service } = serviceWith([payload()]);
    const result = await service.generate({ topic });
    expect(result.questions).toHaveLength(5);
    expect(result.questions.map((question) => question.difficulty)).toEqual([
      1, 1, 2, 2, 3,
    ]);
    expect(
      result.questions.every((question) => question.source === 'AI_UNREVIEWED'),
    ).toBe(true);
    expect(
      result.questions.every((question) => question.concept === undefined),
    ).toBe(true);
  });

  it('repete uma vez depois de JSON inválido', async () => {
    const { service, calls } = serviceWith(['não é json', payload()]);
    await expect(service.generate({ topic })).resolves.toBeDefined();
    expect(calls()).toBe(2);
  });

  it('rejeita depois de duas distribuições inválidas', async () => {
    const invalid = payload({ difficulty: 1 });
    const { service, calls } = serviceWith([invalid, invalid]);
    await expect(service.generate({ topic })).rejects.toThrow('[1,1,2,2,3]');
    expect(calls()).toBe(2);
  });

  it('aceita somente conceitos fornecidos e devolve a referência canônica', async () => {
    const concept = { id: 'catalog:c1', name: 'Operações com frações' };
    const valid = payload({ concept: { id: concept.id, name: concept.name } });
    const { service } = serviceWith([valid]);
    const result = await service.generate({ topic, concepts: [concept] });
    expect(
      result.questions.every((question) => question.concept === concept),
    ).toBe(true);
  });

  it('rejeita conceito inventado mesmo depois da retentativa', async () => {
    const invalid = payload({
      concept: { id: 'inventado', name: 'Inventado' },
    });
    const { service } = serviceWith([invalid, invalid]);
    await expect(
      service.generate({ topic, concepts: [{ id: 'c1', name: 'Frações' }] }),
    ).rejects.toThrow('outside the catalog');
  });

  it('rejeita alternativas repetidas', async () => {
    const parsed = JSON.parse(payload()) as {
      questions: Array<Record<string, unknown>>;
    };
    parsed.questions[0]!.options = ['A', 'B', 'C', 'D'].map((key) => ({
      key,
      text: 'igual',
    }));
    const invalid = JSON.stringify(parsed);
    const { service } = serviceWith([invalid, invalid]);
    await expect(service.generate({ topic })).rejects.toThrow('distinct');
  });
});
