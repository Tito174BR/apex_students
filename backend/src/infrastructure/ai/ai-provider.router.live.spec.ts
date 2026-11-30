// Testes REAIS contra Groq/DeepSeek (npm run test:live). Gastam poucos tokens.
// Cada bloco só roda com a chave do provedor; sem ela, o skip diz qual variável falta.
import {
  AI_MODEL_CATALOG,
  billedTokens,
  catalogModel,
  estimatedCostUsd,
  modelCandidates,
  type AiProviderName,
} from '../../core/ai/model-catalog.js';
import { InferenceGate } from '../../core/ai/inference-gate.js';
import {
  loadAiConfig,
  type AiProviderConfig,
} from '../../platform/config/ai-config.js';
import { AiProviderRouter } from './ai-provider.router.js';
import { TutorService } from '../../modules/ai/tutor.service.js';
import { SUMMARY_MAX_CHARS } from '../../core/tutor/conversation-compaction.js';
import {
  AiProviderHttpError,
  OpenAiCompatibleClient,
} from './openai-compatible.client.js';

const config = loadAiConfig();
const configured = new Map(config.providers.map((p) => [p.name, p]));
const KEY_NAME: Record<AiProviderName, string> = {
  groq: 'GROQ_API_KEY (ou o legado AI_API_KEY)',
  deepseek: 'DEEPSEEK_API_KEY',
};
const PROMPT = {
  messages: [{ role: 'user' as const, content: 'Responda apenas: ok' }],
  temperature: 0,
  maxOutputTokens: 64,
};

// Guarda o SSE bruto para provar que o provedor mandou `usage` (e não a estimativa local).
const rawStreams: string[] = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (String(input).endsWith('/chat/completions') && response.ok) {
    void response
      .clone()
      .text()
      .then((text) => rawStreams.push(text));
  }
  return response;
};

function router(overrides: Partial<typeof config> = {}) {
  return AiProviderRouter.fromConfig(
    { ...config, ...overrides },
    recordingFetch,
  );
}

function report(label: string, value: unknown) {
  console.info(`[live] ${label}: ${JSON.stringify(value)}`);
}

for (const name of ['groq', 'deepseek'] as const) {
  const provider = configured.get(name);
  describe.skipIf(!provider)(`${name} real`, () => {
    const catalog = AI_MODEL_CATALOG.filter((m) => m.provider === name);
    const cheapest = catalog[0]!.id;

    it('autentica e lista os modelos do catálogo', async () => {
      const ids = (
        await new OpenAiCompatibleClient(
          provider!,
          config.timeoutMs,
        ).listModels()
      ).map((m) => m.id);
      const missing = catalog
        .map((m) => m.id)
        .filter((id) => !ids.includes(id));
      report(`${name} modelos do catálogo ausentes no provedor`, missing);
      expect(ids.length).toBeGreaterThan(0);
      expect(missing).toEqual([]);
    });

    it('gera em streaming com usage real e calcula a cota', async () => {
      const before = rawStreams.length;
      const answer = await router({ strategy: 'manual' }).chat({
        ...PROMPT,
        models: [cheapest],
      });
      await vi.waitFor(() => expect(rawStreams.length).toBeGreaterThan(before));
      const raw = rawStreams.at(-1)!;
      const definition = AI_MODEL_CATALOG.find((m) => m.id === answer.model)!;
      report(`${name} resposta`, {
        model: answer.model,
        finishReason: answer.finishReason,
        usage: answer.usage,
        multiplier: definition.creditMultiplier,
        billed: billedTokens(answer.model, answer.usage.totalTokens),
        estimatedCostUsd: estimatedCostUsd(
          answer.model,
          answer.usage.promptTokens,
          answer.usage.completionTokens,
        ),
        usageNoStream: /"prompt_tokens"\s*:/.test(raw),
      });
      expect(answer.model).toBe(cheapest);
      expect(answer.usage.totalTokens).toBeGreaterThan(0);
      expect(raw).toMatch(/"prompt_tokens"\s*:/);
      expect(billedTokens(answer.model, answer.usage.totalTokens)).toBe(
        Math.ceil(answer.usage.totalTokens * definition.creditMultiplier),
      );
    });

    it('recusa chave inválida com 401 sem tentar de novo e sem vazar a chave', async () => {
      const bogus: AiProviderConfig = {
        ...provider!,
        apiKey: 'invalid-live-test-key',
      };
      const error = await new OpenAiCompatibleClient(bogus, config.timeoutMs)
        .chat(cheapest, PROMPT)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AiProviderHttpError);
      expect((error as AiProviderHttpError).status).toBe(401);
      expect((error as AiProviderHttpError).retryable).toBe(false);
      expect(String((error as Error).message)).not.toContain(
        'invalid-live-test-key',
      );
    });

    it('fallback real: modelo inexistente (404) cai para o próximo da lista', async () => {
      const answer = await router({ primary: name }).chat({
        ...PROMPT,
        models: ['apex-modelo-inexistente-live', cheapest],
      });
      report(`${name} fallback respondeu com`, answer.model);
      expect(answer.model).toBe(cheapest);
    });
  });

  if (!provider) {
    it(`${name} real — pulado: defina ${KEY_NAME[name]} no .env`, () => {
      expect(configured.has(name)).toBe(false);
    });
  }
}

describe.skipIf(configured.size === 0)(
  'roteamento real entre provedores',
  () => {
    it('automatic escolhe o modelo do plano e o provedor responde', async () => {
      const models = modelCandidates({
        plan: 'free',
        available: null,
        message: 'Responda apenas: ok',
        strategy: 'automatic',
      }).filter((id) =>
        configured.has(AI_MODEL_CATALOG.find((m) => m.id === id)!.provider),
      );
      const answer = await router({ strategy: 'automatic' }).chat({
        ...PROMPT,
        models,
      });
      report('automatic', { candidates: models, answeredBy: answer.model });
      expect(answer.model).toBe(models[0]);
    });

    it.skipIf(configured.size < 2)(
      'round-robin alterna groq e deepseek em pedidos seguidos',
      async () => {
        const route = router({ strategy: 'round-robin' });
        const answered = [];
        for (const turn of [0, 1]) {
          const models = modelCandidates({
            plan: 'free',
            available: null,
            message: 'Responda apenas: ok',
            strategy: 'round-robin',
            turn,
          });
          answered.push((await route.chat({ ...PROMPT, models })).model);
        }
        report('round-robin', answered);
        expect(
          new Set(answered.map((id) => catalogModel(id)?.provider)).size,
        ).toBe(2);
      },
    );

    it('resumo real da conversa (BR-AI-011) volta validado e com uso', async () => {
      const summary = await new TutorService(router(), null).summarize(
        null,
        [
          { role: 'user', content: 'Quanto é 1/2 + 1/4?' },
          { role: 'assistant', content: '3/4: iguale os denominadores.' },
        ],
        [config.model],
      );
      report('resumo', {
        model: summary.model,
        usage: summary.usage,
        chars: summary.content.length,
      });
      expect(summary.content.length).toBeGreaterThan(0);
      expect(summary.content.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
      expect(summary.usage.totalTokens).toBeGreaterThan(0);
    });

    it('respeita o gate de concorrência (fila cheia é recusada antes do provedor)', async () => {
      const gate = new InferenceGate(1, 0, 1000);
      const clients = new Map(
        [...configured].map(([n, p]) => [
          n,
          new OpenAiCompatibleClient(p, config.timeoutMs),
        ]),
      );
      const route = new AiProviderRouter(config, clients, gate);
      const first = route.chat({ ...PROMPT, models: [config.model] });
      await expect(
        route.chat({ ...PROMPT, models: [config.model] }),
      ).rejects.toThrow();
      await first;
    });
  },
);
