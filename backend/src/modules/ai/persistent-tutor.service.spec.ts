import { describe, expect, it, vi } from 'vitest';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { TutorConversationRepository } from '../../core/ports/tutor-conversation-repository.js';
import {
  ConversationLimitException,
  PersistentTutorService,
} from './persistent-tutor.service.js';
import type { TutorService } from './tutor.service.js';
import {
  AiQuotaExceededException,
  AiUsageService,
} from './ai-usage.service.js';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'STUDENT',
  plan: 'free',
} as AuthAccount;
const organization = {
  id: '00000000-0000-4000-8000-000000000090',
  name: 'Apex',
  slug: 'apex',
  role: 'OWNER' as const,
};

describe('PersistentTutorService', () => {
  describe('compactação de contexto (BR-AI-011)', () => {
    const longHistory = Array.from({ length: 20 }, (_, i) => ({
      id: `m${i}`,
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `mensagem ${i}`,
      createdAt: '2026-10-18T10:00:00.000Z',
    }));

    function setup(summarize: ReturnType<typeof vi.fn>) {
      const repository = {
        history: vi.fn().mockResolvedValue(longHistory),
        saveExchange: vi.fn().mockResolvedValue({}),
        summary: vi.fn().mockResolvedValue(null),
        saveSummary: vi.fn().mockResolvedValue(true),
      };
      const usageRepo = {
        counters: vi.fn(),
        reserve: vi.fn().mockResolvedValue({
          id: 7,
          counters: { tokensThisMonth: 0, questionsToday: 0, assistToday: 0 },
        }),
        finalize: vi.fn().mockResolvedValue(undefined),
        release: vi.fn().mockResolvedValue(undefined),
        record: vi.fn().mockResolvedValue(undefined),
      };
      const reply = vi.fn().mockResolvedValue({
        model: 'openai/gpt-oss-20b',
        content: 'resposta',
        finishReason: 'stop',
        usage: { promptTokens: 50, completionTokens: 50, totalTokens: 100 },
      });
      const service = new PersistentTutorService(
        repository as unknown as TutorConversationRepository,
        { reply, summarize } as unknown as TutorService,
        new AiUsageService(usageRepo),
      );
      const send = () =>
        service.send(
          account,
          organization,
          '00000000-0000-4000-8000-000000000091',
          '00000000-0000-4000-8000-000000000002',
          'nova pergunta',
        );
      return { repository, usageRepo, reply, send };
    }

    it('resume o que saiu da janela, cobra como tutor.compact e envia o resumo ao tutor', async () => {
      const summarize = vi.fn().mockResolvedValue({
        model: 'openai/gpt-oss-20b',
        content: 'Estudante revisou frações.',
        finishReason: 'stop',
        usage: { promptTokens: 200, completionTokens: 30, totalTokens: 230 },
      });
      const { repository, usageRepo, reply, send } = setup(summarize);

      const result = await send();

      expect(summarize.mock.calls[0]![0]).toBeNull();
      expect(summarize.mock.calls[0]![1]).toHaveLength(8);
      expect(usageRepo.record).toHaveBeenCalledWith(
        account.id,
        expect.objectContaining({
          operation: 'tutor.compact',
          billedTokens: 230,
        }),
      );
      expect(repository.saveSummary).toHaveBeenCalledWith(
        account.id,
        account.role,
        organization.id,
        '00000000-0000-4000-8000-000000000002',
        { content: 'Estudante revisou frações.', covers: 8 },
        0,
      );
      expect(reply.mock.calls[0]![0]).toMatchObject({
        summary: 'Estudante revisou frações.',
      });
      // Cota devolvida soma resumo + resposta; só a resposta conta como pergunta.
      expect(result.quota.tokens.used).toBe(330);
      expect(result.quota.questions.usedToday).toBe(1);
    });

    it('se o resumo falhar, responde sem ele e não cobra o resumo', async () => {
      const { repository, usageRepo, reply, send } = setup(
        vi.fn().mockRejectedValue(new Error('provider down')),
      );

      await expect(send()).resolves.toMatchObject({ content: 'resposta' });
      expect(usageRepo.record).not.toHaveBeenCalled();
      expect(repository.saveSummary).not.toHaveBeenCalled();
      expect(reply.mock.calls[0]![0]).not.toHaveProperty('summary');
      expect(usageRepo.finalize).toHaveBeenCalledOnce();
    });
  });

  it('uses only persisted history and saves the validated provider exchange', async () => {
    const history = [
      {
        id: '00000000-0000-4000-8000-000000000010',
        role: 'user' as const,
        content: 'O que é proporção?',
        createdAt: '2026-10-18T10:00:00.000Z',
      },
    ];
    const saved = {
      user: {
        id: '00000000-0000-4000-8000-000000000011',
        role: 'user' as const,
        content: 'Dê um exemplo',
        createdAt: '2026-10-18T10:01:00.000Z',
      },
      assistant: {
        id: '00000000-0000-4000-8000-000000000012',
        role: 'assistant' as const,
        content: 'Um exemplo...',
        createdAt: '2026-10-18T10:01:01.000Z',
      },
    };
    const saveExchange = vi.fn().mockResolvedValue(saved);
    const repository = {
      history: vi.fn().mockResolvedValue(history),
      saveExchange,
      summary: vi.fn().mockResolvedValue(null),
    } as unknown as TutorConversationRepository;
    const reply = vi.fn().mockResolvedValue({
      model: 'qwen',
      content: saved.assistant.content,
      finishReason: 'stop',
      usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
    });
    const service = new PersistentTutorService(
      repository,
      {
        reply,
      } as unknown as TutorService,
      new AiUsageService(null),
    );

    const result = await service.send(
      account,
      organization,
      '00000000-0000-4000-8000-000000000091',
      '00000000-0000-4000-8000-000000000002',
      'Dê um exemplo',
    );

    expect(reply).toHaveBeenCalledWith({
      message: 'Dê um exemplo',
      history: [{ role: 'user', content: 'O que é proporção?' }],
      context: undefined,
      maxResponseChars: 500,
      // Sem serviço de contexto configurado: segue sem blocos extras (BR-AI-014).
      contextBlocks: [],
      excerpts: [],
      memories: [],
    });
    expect(saveExchange).toHaveBeenCalledWith(
      account.id,
      account.role,
      organization.id,
      '00000000-0000-4000-8000-000000000002',
      {
        user: 'Dê um exemplo',
        assistant: 'Um exemplo...',
        model: 'qwen',
        finishReason: 'stop',
      },
    );
    expect(result.messages).toEqual(saved);
  });

  it('does not call the provider for a conversation outside the user scope', async () => {
    const repository = {
      history: vi.fn().mockResolvedValue(null),
    } as unknown as TutorConversationRepository;
    const reply = vi.fn();
    const service = new PersistentTutorService(
      repository,
      {
        reply,
      } as unknown as TutorService,
      new AiUsageService(null),
    );

    await expect(
      service.send(
        account,
        organization,
        '00000000-0000-4000-8000-000000000091',
        '00000000-0000-4000-8000-000000000099',
        'Teste',
      ),
    ).rejects.toThrow('conversation not found');
    expect(reply).not.toHaveBeenCalled();
  });

  it('bloqueia antes de chamar a IA quando a cota acabou', async () => {
    const repository = {
      history: vi.fn().mockResolvedValue([]),
      saveExchange: vi.fn(),
      summary: vi.fn().mockResolvedValue(null),
    } as unknown as TutorConversationRepository;
    const reply = vi.fn();
    const usage = new AiUsageService({
      counters: vi.fn().mockResolvedValue({
        tokensThisMonth: 100_000,
        questionsToday: 0,
        assistToday: 0,
      }),
      reserve: vi.fn().mockResolvedValue({
        id: null,
        counters: {
          tokensThisMonth: 100_000,
          questionsToday: 0,
          assistToday: 0,
        },
      }),
      finalize: vi.fn(),
      release: vi.fn(),
      record: vi.fn(),
    });
    const service = new PersistentTutorService(
      repository,
      { reply } as unknown as TutorService,
      usage,
    );

    await expect(
      service.send(
        account,
        organization,
        '00000000-0000-4000-8000-000000000091',
        '00000000-0000-4000-8000-000000000002',
        'Mais uma',
      ),
    ).rejects.toBeInstanceOf(AiQuotaExceededException);
    expect(reply).not.toHaveBeenCalled();
    expect(repository.saveExchange).not.toHaveBeenCalled();
  });

  it('registra os tokens da resposta e devolve a cota atualizada', async () => {
    const saved = { user: { id: 'u' }, assistant: { id: 'a' } };
    const repository = {
      history: vi.fn().mockResolvedValue([]),
      saveExchange: vi.fn().mockResolvedValue(saved),
      summary: vi.fn().mockResolvedValue(null),
    } as unknown as TutorConversationRepository;
    const finalize = vi.fn().mockResolvedValue(undefined);
    const usage = new AiUsageService({
      counters: vi.fn().mockResolvedValue({
        tokensThisMonth: 50_000,
        questionsToday: 2,
        assistToday: 0,
      }),
      reserve: vi.fn().mockResolvedValue({
        id: 41,
        counters: {
          tokensThisMonth: 50_000,
          questionsToday: 2,
          assistToday: 0,
        },
      }),
      finalize,
      release: vi.fn(),
      record: vi.fn(),
    });
    const service = new PersistentTutorService(
      repository,
      {
        reply: vi.fn().mockResolvedValue({
          model: 'qwen',
          content: 'ok',
          finishReason: 'stop',
          usage: {
            promptTokens: 600,
            completionTokens: 400,
            totalTokens: 1000,
          },
        }),
      } as unknown as TutorService,
      usage,
    );

    const result = await service.send(
      account,
      organization,
      '00000000-0000-4000-8000-000000000091',
      '00000000-0000-4000-8000-000000000002',
      'Oi',
    );

    expect(finalize).toHaveBeenCalledWith(
      account.id,
      41,
      expect.objectContaining({
        conversationId: '00000000-0000-4000-8000-000000000002',
        operation: 'tutor.chat',
        promptTokens: 600,
        completionTokens: 400,
      }),
    );
    expect(result.quota.tokens.used).toBe(51_000);
    expect(result.quota.tokens.percent).toBe(51);
  });

  it('limita as conversas guardadas por plano: 3, 10 e 30', async () => {
    const conversations = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `c${i}` }));
    const build = (count: number) =>
      new PersistentTutorService(
        {
          list: vi.fn().mockResolvedValue(conversations(count)),
          create: vi.fn().mockResolvedValue({ id: 'new' }),
        } as unknown as TutorConversationRepository,
        {} as unknown as TutorService,
        new AiUsageService(null),
      );

    await expect(
      build(3).create(account, organization, { title: 'x' }),
    ).rejects.toBeInstanceOf(ConversationLimitException);
    await expect(
      build(2).create(account, organization, { title: 'x' }),
    ).resolves.toEqual({ id: 'new' });
    await expect(
      build(9).create({ ...account, plan: 'pro' }, organization, {
        title: 'x',
      }),
    ).resolves.toEqual({ id: 'new' });
    await expect(
      build(10).create({ ...account, plan: 'pro' }, organization, {
        title: 'x',
      }),
    ).rejects.toBeInstanceOf(ConversationLimitException);
    await expect(
      build(29).create({ ...account, plan: 'apex' }, organization, {
        title: 'x',
      }),
    ).resolves.toEqual({ id: 'new' });
    await expect(
      build(30).create({ ...account, plan: 'apex' }, organization, {
        title: 'x',
      }),
    ).rejects.toBeInstanceOf(ConversationLimitException);
  });

  it('envia ao tutor o limite de caracteres do plano da conta', async () => {
    const reply = vi.fn().mockResolvedValue({
      model: 'm',
      content: 'ok',
      finishReason: 'stop',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    });
    const service = new PersistentTutorService(
      {
        history: vi.fn().mockResolvedValue([]),
        saveExchange: vi.fn().mockResolvedValue({}),
        summary: vi.fn().mockResolvedValue(null),
      } as unknown as TutorConversationRepository,
      { reply } as unknown as TutorService,
      new AiUsageService(null),
    );
    await service.send(
      { ...account, plan: 'apex' },
      organization,
      '00000000-0000-4000-8000-000000000091',
      '00000000-0000-4000-8000-000000000002',
      'Oi',
    );
    expect(reply).toHaveBeenCalledWith(
      expect.objectContaining({ maxResponseChars: 2_000 }),
    );
  });

  describe('caminho com RAG (só recuperação, Fase 4)', () => {
    function ragService(rag: { retrieve: ReturnType<typeof vi.fn> }) {
      const reply = vi.fn().mockResolvedValue({
        content: 'Resposta fundamentada.',
        model: 'groq/llama',
        finishReason: 'stop',
        usage: { promptTokens: 300, completionTokens: 40, totalTokens: 340 },
        sources: [],
      });
      const finalize = vi.fn().mockResolvedValue(undefined);
      const service = new PersistentTutorService(
        {
          history: vi.fn().mockResolvedValue([]),
          saveExchange: vi.fn().mockResolvedValue({}),
          summary: vi.fn().mockResolvedValue(null),
        } as unknown as TutorConversationRepository,
        { reply } as unknown as TutorService,
        new AiUsageService({
          counters: vi.fn().mockResolvedValue({
            tokensThisMonth: 0,
            questionsToday: 0,
            assistToday: 0,
          }),
          reserve: vi.fn().mockResolvedValue({
            id: 42,
            counters: { tokensThisMonth: 0, questionsToday: 0, assistToday: 0 },
          }),
          finalize,
          release: vi.fn(),
          record: vi.fn(),
        }),
        rag as never,
        {
          list: vi.fn().mockResolvedValue([{ content: 'Prefere exemplos.' }]),
        } as never,
      );
      return { service, reply, finalize };
    }
    const send = (service: PersistentTutorService) =>
      service.send(
        account,
        organization,
        '00000000-0000-4000-8000-000000000091',
        '00000000-0000-4000-8000-000000000002',
        'Explique proporção',
        undefined,
        ['groq/llama'],
      );

    it('busca no /retrieve e responde pelo roteador com o modelo escolhido e o uso real', async () => {
      const rag = {
        retrieve: vi.fn().mockResolvedValue({
          sources: [
            {
              document_id: 'private-document-id',
              source: '/data/private/Concurso.docx',
              page: 3,
              text: 'Proporção é a igualdade entre duas razões.',
            },
          ],
        }),
      };
      const t = ragService(rag);
      const result = await send(t.service);

      // O escopo autorizado (BR-CONTENT-008) é montado pelo serviço de documentos.
      expect(rag.retrieve).toHaveBeenCalledWith(
        account,
        organization,
        '00000000-0000-4000-8000-000000000091',
        'Explique proporção',
        4,
      );
      const request = t.reply.mock.calls[0]![0];
      expect(request.models).toEqual(['groq/llama']);
      expect(request.memories).toEqual(['Prefere exemplos.']);
      expect(request.excerpts).toEqual([
        {
          chunkId: 'rag-1',
          title: 'Material do aluno 1, página 3',
          sourceUrl: '',
          body: 'Proporção é a igualdade entre duas razões.',
        },
      ]);
      expect(JSON.stringify(request)).not.toContain('private-document-id');
      expect(JSON.stringify(request)).not.toContain('/data/private');
      expect(t.finalize).toHaveBeenCalledWith(
        account.id,
        42,
        expect.objectContaining({
          model: 'groq/llama',
          promptTokens: 300,
          completionTokens: 40,
        }),
      );
      expect(JSON.stringify(result)).not.toContain('Proporção é a igualdade');
    });

    it('se o RAG falhar, responde sem os trechos em vez de derrubar o tutor', async () => {
      const t = ragService({
        retrieve: vi.fn().mockRejectedValue(new Error('down')),
      });
      const result = await send(t.service);
      expect(result.content).toBe('Resposta fundamentada.');
      expect(t.reply.mock.calls[0]![0].excerpts).toEqual([]);
    });

    it('a cota esgotada barra antes de chamar o RAG', async () => {
      const rag = { retrieve: vi.fn() };
      const service = new PersistentTutorService(
        {
          history: vi.fn().mockResolvedValue([]),
          saveExchange: vi.fn(),
          summary: vi.fn().mockResolvedValue(null),
        } as unknown as TutorConversationRepository,
        {} as unknown as TutorService,
        new AiUsageService({
          counters: vi.fn().mockResolvedValue({
            tokensThisMonth: 100_000,
            questionsToday: 0,
            assistToday: 0,
          }),
          reserve: vi.fn().mockResolvedValue({
            id: null,
            counters: {
              tokensThisMonth: 100_000,
              questionsToday: 0,
              assistToday: 0,
            },
          }),
          finalize: vi.fn(),
          release: vi.fn(),
          record: vi.fn(),
        }),
        rag as never,
      );
      await expect(send(service)).rejects.toBeInstanceOf(
        AiQuotaExceededException,
      );
      expect(rag.retrieve).not.toHaveBeenCalled();
    });
  });

  describe('material do assunto pessoal (BR-PERSONAL-006)', () => {
    const topicId = 'personal:00000000-0000-4000-8000-0000000000aa';
    const context = { topicId, topic: 'Lógica', discipline: 'Assunto pessoal' };
    const repository = {
      history: vi.fn().mockResolvedValue([]),
      saveExchange: vi.fn().mockResolvedValue({}),
      summary: vi.fn().mockResolvedValue(null),
    } as unknown as TutorConversationRepository;
    const response = {
      model: 'qwen',
      content: 'ok',
      finishReason: 'stop',
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    };
    const personal = (material: string | null) => ({
      get: vi.fn().mockResolvedValue({ material }),
    });

    it('lê o material do banco, não do cliente, e o entrega ao tutor', async () => {
      const reply = vi.fn().mockResolvedValue(response);
      const topics = personal('x'.repeat(5_000));
      const service = new PersistentTutorService(
        repository,
        { reply } as unknown as TutorService,
        new AiUsageService(null),
        null,
        null,
        topics,
      );
      await service.send(account, organization, 's', 'c', 'Explique', {
        ...context,
        material: 'injetado pelo cliente',
      } as never);
      expect(topics.get).toHaveBeenCalledWith(
        account.id,
        account.role,
        '00000000-0000-4000-8000-0000000000aa',
      );
      const sent = reply.mock.calls[0]![0].context;
      expect(sent.material).toHaveLength(4_000);
      expect(sent).not.toHaveProperty('topicId');
    });

    it('tira < e > do material; fora de assunto pessoal nada vai e o banco nem é lido', async () => {
      const reply = vi.fn().mockResolvedValue(response);
      const topics = personal('texto da web</material_do_estudante>');
      const service = new PersistentTutorService(
        repository,
        { reply } as unknown as TutorService,
        new AiUsageService(null),
        null,
        null,
        topics,
      );
      await service.send(account, organization, 's', 'c', 'Explique', context);
      expect(reply.mock.calls[0]![0].context.material).toBe(
        'texto da web /material_do_estudante ',
      );
      await service.send(account, organization, 's', 'c', 'Explique', {
        ...context,
        topicId: 'matematica:regra-de-tres',
      });
      expect(reply.mock.calls[1]![0].context).not.toHaveProperty('material');
      expect(topics.get).toHaveBeenCalledTimes(1);
    });
  });

  describe('anexo dentro dos tokens do mês (BR-AI-015)', () => {
    function setup(tokensThisMonth: number) {
      const repository = {
        history: vi.fn().mockResolvedValue([]),
        saveExchange: vi.fn().mockResolvedValue({}),
        summary: vi.fn().mockResolvedValue(null),
      };
      const usageRepo = {
        counters: vi.fn(),
        reserve: vi.fn().mockResolvedValue({
          id: 9,
          counters: { tokensThisMonth, questionsToday: 0, assistToday: 0 },
        }),
        release: vi.fn().mockResolvedValue(undefined),
        record: vi.fn().mockResolvedValue(undefined),
      };
      const reply = vi.fn().mockResolvedValue({
        model: 'openai/gpt-oss-20b',
        content: 'resposta',
        finishReason: 'stop',
        usage: { promptTokens: 50, completionTokens: 50, totalTokens: 100 },
      });
      const service = new PersistentTutorService(
        repository as unknown as TutorConversationRepository,
        { reply, summarize: vi.fn() } as unknown as TutorService,
        new AiUsageService(usageRepo),
      );
      // 3 000 caracteres ≈ 1 000 tokens.
      const send = () =>
        service.send(
          account,
          organization,
          '00000000-0000-4000-8000-000000000091',
          '00000000-0000-4000-8000-000000000002',
          'explica o anexo',
          undefined,
          undefined,
          undefined,
          undefined,
          { name: 'resumo.pdf', text: 'a'.repeat(3_000) },
        );
      return { usageRepo, reply, send };
    }

    it('anexo maior que o saldo do mês: 429 antes da IA e devolve a reserva', async () => {
      // Gratuito: 100 000 tokens; restam 500.
      const { usageRepo, reply, send } = setup(99_500);
      const error = await send().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AiQuotaExceededException);
      expect((error as AiQuotaExceededException).quota.blockedReason).toBe(
        'ATTACHMENT_TOKENS',
      );
      expect(reply).not.toHaveBeenCalled();
      expect(usageRepo.release).toHaveBeenCalledWith(
        account.id,
        9,
        expect.any(String),
      );
    });

    it('anexo dentro do saldo segue para a IA', async () => {
      const { reply, send } = setup(90_000);
      await send();
      expect(reply.mock.calls[0]![0].attachment.name).toBe('resumo.pdf');
    });
  });
});
