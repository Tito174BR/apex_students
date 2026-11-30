import type { SubscriptionPlan } from '../subscription/plan-catalog.js';

/**
 * Catálogo de modelos de chat (BR-AI-009/BR-AI-010). O servidor só usa modelos
 * daqui; a disponibilidade real vem do `GET /models` de cada provedor em tempo
 * de execução, porque os provedores descontinuam modelos sem aviso.
 * Ids e preços conferidos em 2026-11-08 nas documentações oficiais.
 */
export const AUTO_MODEL = 'auto';

export const AI_PROVIDERS = ['groq', 'deepseek'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

export const ROUTING_STRATEGIES = [
  'automatic',
  'round-robin',
  'fallback',
  'manual',
] as const;
export type RoutingStrategy = (typeof ROUTING_STRATEGIES)[number];

export type AiModelTier = 'economico' | 'avancado' | 'premium';
export type AiModelCapability = 'tutor' | 'long-context' | 'structured-output';

export interface AiModelDefinition {
  /** Id exato aceito pela API do provedor. */
  id: string;
  provider: AiProviderName;
  label: string;
  description: string;
  tier: AiModelTier;
  /** Tokens cobrados da cota = tokens usados × multiplicador. */
  creditMultiplier: number;
  plans: readonly SubscriptionPlan[];
  contextWindow: number;
  capabilities: readonly AiModelCapability[];
  /** Custo financeiro estimado (USD por 1M tokens, preço cheio). Não é crédito do aluno. */
  usdPerMillion: { input: number; output: number };
}

const ALL: readonly SubscriptionPlan[] = ['free', 'pro', 'apex'];
const PAID: readonly SubscriptionPlan[] = ['pro', 'apex'];

export const AI_MODEL_CATALOG: readonly AiModelDefinition[] = [
  {
    id: 'openai/gpt-oss-20b',
    provider: 'groq',
    label: 'GPT OSS 20B',
    description: 'Respostas objetivas, questões e tarefas estruturadas.',
    tier: 'economico',
    creditMultiplier: 1,
    plans: ALL,
    contextWindow: 131_072,
    capabilities: ['tutor', 'structured-output'],
    usdPerMillion: { input: 0.075, output: 0.3 },
  },
  {
    id: 'deepseek-flash',
    provider: 'deepseek',
    label: 'DeepSeek Flash',
    description: 'Respostas rápidas com memória longa da conversa.',
    tier: 'economico',
    creditMultiplier: 1,
    plans: ALL,
    contextWindow: 1_048_576,
    capabilities: ['tutor', 'long-context', 'structured-output'],
    usdPerMillion: { input: 0.3, output: 1.2 },
  },
  {
    id: 'openai/gpt-oss-120b',
    provider: 'groq',
    label: 'GPT OSS 120B',
    description: 'Explicações detalhadas e raciocínio passo a passo.',
    tier: 'avancado',
    creditMultiplier: 1.5,
    plans: PAID,
    contextWindow: 131_072,
    capabilities: ['tutor', 'structured-output'],
    usdPerMillion: { input: 0.15, output: 0.6 },
  },
  {
    id: 'qwen/qwen3.8-27b',
    provider: 'groq',
    label: 'Qwen 3.8 27B (preview)',
    description: 'Análises elaboradas; modelo em prévia no provedor.',
    tier: 'premium',
    creditMultiplier: 2,
    plans: ['apex'],
    contextWindow: 131_072,
    capabilities: ['tutor'],
    usdPerMillion: { input: 0.8, output: 4 },
  },
  {
    id: 'deepseek-v4-pro',
    provider: 'deepseek',
    label: 'DeepSeek V4 Pro',
    description: 'Análises complexas e planejamento aprofundado.',
    tier: 'premium',
    creditMultiplier: 3,
    plans: ['apex'],
    contextWindow: 1_048_576,
    capabilities: ['tutor', 'long-context', 'structured-output'],
    usdPerMillion: { input: 1.32, output: 3.96 },
  },
];

const TIER_ORDER: Record<AiModelTier, number> = {
  economico: 0,
  avancado: 1,
  premium: 2,
};

/** Mensagem acima disto é tratada como pedido complexo no modo automático. */
const COMPLEX_MESSAGE_CHARS = 1_800;

export class AiModelNotAllowedError extends Error {
  constructor(readonly modelId: string) {
    super('AI model is not available for this plan');
  }
}

export function catalogModel(id: string): AiModelDefinition | undefined {
  return AI_MODEL_CATALOG.find((model) => model.id === id);
}

/** `available = null` quando nenhum provedor respondeu: não esconde nada. */
export function selectableModels(
  plan: SubscriptionPlan,
  available: ReadonlySet<string> | null,
): AiModelDefinition[] {
  return AI_MODEL_CATALOG.filter(
    (model) =>
      model.plans.includes(plan) &&
      (available === null || available.has(model.id)),
  );
}

export interface CandidateInput {
  plan: SubscriptionPlan;
  requested?: string;
  available: ReadonlySet<string> | null;
  message: string;
  strategy?: RoutingStrategy;
  /** Contador de pedidos, usado só pelo round-robin. */
  turn?: number;
  /** Provedor principal da estratégia `fallback`. */
  primary?: AiProviderName;
  /** Modelo padrão quando `manual` chega sem escolha do aluno. */
  defaultModel?: string;
}

/**
 * Ordem de tentativa: o primeiro é o escolhido, os demais são reserva se o
 * provedor recusar antes de responder. A reserva nunca sai do plano, e a
 * cobrança usa o modelo que de fato respondeu.
 */
export function modelCandidates(input: CandidateInput): string[] {
  const requested = input.requested ?? AUTO_MODEL;
  const strategy = input.strategy ?? 'automatic';
  const inPlan = AI_MODEL_CATALOG.filter((model) =>
    model.plans.includes(input.plan),
  );
  if (requested !== AUTO_MODEL && !inPlan.some((m) => m.id === requested)) {
    throw new AiModelNotAllowedError(requested);
  }
  if (strategy === 'manual') {
    // Manual não troca de modelo nem de provedor sozinho.
    const fixed =
      requested !== AUTO_MODEL
        ? requested
        : (inPlan.find((m) => m.id === input.defaultModel)?.id ??
          inPlan[0]?.id);
    return fixed ? [fixed] : [];
  }

  const usable = selectableModels(input.plan, input.available);
  const pool = usable.length ? usable : inPlan;
  const complex = input.message.length > COMPLEX_MESSAGE_CHARS;
  // Automático: pedido simples começa no mais barato; complexo, no melhor do plano.
  let ordered = [...pool].sort(
    (a, b) =>
      (complex
        ? TIER_ORDER[b.tier] - TIER_ORDER[a.tier]
        : TIER_ORDER[a.tier] - TIER_ORDER[b.tier]) || costOf(a) - costOf(b),
  );

  if (strategy === 'fallback' && input.primary) {
    ordered = providerFirst(ordered, [input.primary]);
  }
  if (strategy === 'round-robin') {
    const providers = [...new Set(ordered.map((m) => m.provider))];
    const shift =
      Math.abs(Math.trunc(input.turn ?? 0)) % (providers.length || 1);
    ordered = providerFirst(ordered, [
      ...providers.slice(shift),
      ...providers.slice(0, shift),
    ]);
  }

  const ids = ordered.map((model) => model.id);
  if (requested === AUTO_MODEL) return ids;
  return [requested, ...ids.filter((id) => id !== requested)];
}

/**
 * Provedor em cooldown vai para o fim (não sai): se todos estiverem em
 * cooldown ainda há o que tentar. A ordem relativa é preservada.
 */
export function deprioritizeCoolingDown(
  ids: readonly string[],
  coolingDown: ReadonlySet<string>,
): string[] {
  const cooling = (id: string) =>
    coolingDown.has(catalogModel(id)?.provider ?? '') ? 1 : 0;
  return [...ids].sort((a, b) => cooling(a) - cooling(b));
}

/** Modelo fora do catálogo (ex.: `AI_MODEL` de fluxos internos) conta 1×. */
export function billedTokens(modelId: string, tokens: number): number {
  const multiplier = catalogModel(modelId)?.creditMultiplier ?? 1;
  return Math.ceil(Math.max(0, tokens) * multiplier);
}

/** Custo financeiro estimado em USD; `null` para modelo fora do catálogo. */
export function estimatedCostUsd(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
): number | null {
  const model = catalogModel(modelId);
  if (!model) return null;
  const usd =
    (Math.max(0, promptTokens) * model.usdPerMillion.input +
      Math.max(0, completionTokens) * model.usdPerMillion.output) /
    1_000_000;
  return Math.round(usd * 1e8) / 1e8;
}

function costOf(model: AiModelDefinition): number {
  return model.usdPerMillion.input + model.usdPerMillion.output;
}

function providerFirst(
  models: AiModelDefinition[],
  order: readonly AiProviderName[],
): AiModelDefinition[] {
  const rank = (m: AiModelDefinition) => {
    const index = order.indexOf(m.provider);
    return index === -1 ? order.length : index;
  };
  return [...models].sort((a, b) => rank(a) - rank(b));
}
