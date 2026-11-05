import type {
  AiChatRequest,
  AiChatResponse,
  AiModel,
  AiProvider,
} from '../../core/ports/ai-provider.js';
import type { AiConfig } from '../../platform/config/ai-config.js';

type Fetcher = typeof fetch;

interface ChatApiResponse {
  model?: unknown;
  choices?: Array<{
    finish_reason?: unknown;
    message?: { content?: unknown };
  }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
}

export class ApexAiProvider implements AiProvider {
  constructor(
    private readonly config: AiConfig,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  async health(): Promise<boolean> {
    try {
      const response = await this.request('/health', { authenticated: false });
      return response.ok;
    } catch {
      return false;
    }
  }

  async listModels(): Promise<AiModel[]> {
    const response = await this.request('/models');
    const payload = (await response.json()) as {
      data?: Array<{ id?: unknown }>;
    };
    return (payload.data ?? [])
      .filter((model): model is { id: string } => typeof model.id === 'string')
      .map(({ id }) => ({ id }));
  }

  async chat(input: AiChatRequest): Promise<AiChatResponse> {
    const response = await this.request('/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: this.config.model,
        messages: input.messages,
        temperature: input.temperature,
        max_tokens: input.maxOutputTokens,
        stream: false,
      }),
    });
    const payload = (await response.json()) as ChatApiResponse;
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;

    if (typeof content !== 'string') {
      throw new Error('AI provider returned an invalid chat response');
    }

    return {
      model:
        typeof payload.model === 'string' ? payload.model : this.config.model,
      content,
      finishReason:
        typeof choice?.finish_reason === 'string'
          ? choice.finish_reason
          : 'unknown',
      usage: {
        promptTokens: numberOrZero(payload.usage?.prompt_tokens),
        completionTokens: numberOrZero(payload.usage?.completion_tokens),
        totalTokens: numberOrZero(payload.usage?.total_tokens),
      },
    };
  }

  private async request(
    path: string,
    init: RequestInit & { authenticated?: boolean } = {},
  ): Promise<Response> {
    const { authenticated = true, ...requestInit } = init;
    if (authenticated && !this.config.apiKey) {
      throw new Error('AI_API_KEY is not configured');
    }

    const headers = new Headers(requestInit.headers);
    headers.set('Accept', 'application/json');
    if (requestInit.body) headers.set('Content-Type', 'application/json');
    if (authenticated) {
      headers.set('Authorization', `Bearer ${this.config.apiKey}`);
    }

    const response = await this.fetcher(`${this.config.baseUrl}${path}`, {
      ...requestInit,
      signal: AbortSignal.timeout(this.config.timeoutMs),
      headers,
    });

    if (!response.ok) {
      const retryAfter = response.headers.get('retry-after');
      throw new Error(
        `AI provider request failed (${response.status})${retryAfter ? `; retry after ${retryAfter}` : ''}`,
      );
    }

    return response;
  }
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
