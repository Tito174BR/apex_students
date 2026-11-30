/** Pesquisa na web pela IA (padrão: modelo do Groq com busca embutida) ou pelo Firecrawl. */
export type ResearchProvider = 'ai' | 'firecrawl';

export interface ResearchConfig {
  provider: ResearchProvider;
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  /** Modelo com busca na web (só `ai`). */
  model: string;
  /** Pesquisas por mês para todas as contas juntas (custo do provedor). */
  monthlySearches: number;
}

/**
 * `RESEARCH_PROVIDER=ai` (padrão) usa a chave do Groq (`GROQ_API_KEY`); `firecrawl` usa
 * `FIRECRAWL_API_KEY`. Sem a chave do escolhido, a pesquisa na web fica desligada.
 */
export function loadResearchConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResearchConfig | null {
  const provider: ResearchProvider =
    env.RESEARCH_PROVIDER?.trim() === 'firecrawl' ? 'firecrawl' : 'ai';
  const apiKey = (
    provider === 'ai' ? env.GROQ_API_KEY : env.FIRECRAWL_API_KEY
  )?.trim();
  if (!apiKey) return null;
  const timeout = Number(
    provider === 'ai' ? env.RESEARCH_TIMEOUT_MS : env.FIRECRAWL_TIMEOUT_MS,
  );
  const budget = Number(
    env.RESEARCH_MONTHLY_SEARCHES ?? env.FIRECRAWL_MONTHLY_SEARCHES,
  );
  return {
    provider,
    apiKey,
    baseUrl: (provider === 'ai'
      ? env.GROQ_BASE_URL?.trim() || 'https://api.groq.com/openai/v1'
      : env.FIRECRAWL_BASE_URL?.trim() || 'https://api.firecrawl.dev'
    ).replace(/\/+$/, ''),
    timeoutMs:
      Number.isInteger(timeout) &&
      timeout >= 5_000 &&
      timeout <= (provider === 'ai' ? 120_000 : 90_000)
        ? timeout
        : provider === 'ai'
          ? 60_000
          : 30_000,
    model: env.RESEARCH_MODEL?.trim() || 'openai/gpt-oss-20b',
    // shortcut: tetos iniciais (IA ~8 mil tokens por pesquisa; Firecrawl ~7 créditos); subir
    // com RESEARCH_MONTHLY_SEARCHES ao contratar plano maior (docs/OPERACAO.md).
    monthlySearches:
      Number.isInteger(budget) && budget >= 1 && budget <= 1_000_000
        ? budget
        : provider === 'ai'
          ? 1_000
          : 120,
  };
}
