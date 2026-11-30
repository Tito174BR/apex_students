import type {
  AiChatRequest,
  AiChatResponse,
  AiMessage,
  AiModel,
} from '../../core/ports/ai-provider.js';
import type { AiProviderConfig } from '../../platform/config/ai-config.js';
import { Logger } from '@nestjs/common';
import { estimateTokens } from '../../core/tutor/token-estimate.js';

type Fetcher = typeof fetch;

interface ChatStreamChunk {
  choices?: Array<{
    finish_reason?: unknown;
    delta?: { content?: unknown };
  }>;
  usage?: {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
  /** Groq também informa o uso aqui no último evento. */
  x_groq?: { usage?: ChatStreamChunk['usage'] };
}

/** Cliente de um provedor OpenAI-compatible (Groq, DeepSeek). A escolha entre provedores fica no AiProviderRouter. */
export class OpenAiCompatibleClient {
  private readonly logger = new Logger(OpenAiCompatibleClient.name);

  constructor(
    private readonly config: AiProviderConfig,
    private readonly timeoutMs: number,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  get name(): string {
    return this.config.name;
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

  /** Uma tentativa, um modelo. Erro depois do primeiro byte nunca vira AiProviderHttpError. */
  async chat(model: string, input: AiChatRequest): Promise<AiChatResponse> {
    const response = await this.request('/chat/completions', {
      method: 'POST',
      headers: { Accept: 'text/event-stream' },
      body: JSON.stringify({
        ...this.config.extraBody,
        model,
        messages: input.messages.map(toWireMessage),
        temperature: input.temperature,
        max_tokens: input.maxOutputTokens,
        // Só a família gpt-oss aceita "low"; outros modelos recusariam o parâmetro.
        ...(input.reasoning && model.startsWith('openai/gpt-oss')
          ? { reasoning_effort: input.reasoning }
          : {}),
        stream: true,
        stream_options: { include_usage: true },
      }),
    });
    return readChatStream(response, model, input.messages);
  }

  private async request(
    path: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const startedAt = Date.now();
    const headers = new Headers(init.headers);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    if (init.body) headers.set('Content-Type', 'application/json');
    headers.set('Authorization', `Bearer ${this.config.apiKey}`);

    let response: Response;
    try {
      response = await this.fetcher(`${this.config.baseUrl}${path}`, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
        headers,
      });
    } catch (error) {
      this.logger.error(
        `${this.config.name} ${path} failed after ${Date.now() - startedAt}ms: ${errorName(error)}`,
      );
      // Sem resposta (rede, DNS, timeout antes do cabeçalho): provedor fora, pode trocar.
      throw new AiProviderHttpError(0, null);
    }

    if (!response.ok) {
      const retryAfter = response.headers.get('retry-after');
      this.logger.error(
        `${this.config.name} ${path} returned ${response.status} after ${Date.now() - startedAt}ms`,
      );
      // DeepSeek responde 400 (não 404) para modelo inexistente; tratar igual a modelo removido.
      const status =
        response.status === 400 && UNKNOWN_MODEL.test(await response.text())
          ? 404
          : response.status;
      throw new AiProviderHttpError(status, retryAfter);
    }

    return response;
  }
}

const UNKNOWN_MODEL =
  /supported API model names|model[^"]{0,40}(not exist|does not exist|not found)/i;

export class AiProviderHttpError extends Error {
  /** Pedido de espera do provedor (cabeçalho Retry-After em segundos). */
  readonly retryAfterMs: number | undefined;

  constructor(
    readonly status: number,
    retryAfter: string | null,
  ) {
    super(
      status === 0
        ? 'AI provider unreachable'
        : `AI provider request failed (${status})${retryAfter ? `; retry after ${retryAfter}` : ''}`,
    );
    const seconds = Number(retryAfter);
    this.retryAfterMs =
      retryAfter && Number.isFinite(seconds) && seconds > 0
        ? seconds * 1000
        : undefined;
  }

  /**
   * 0 = sem resposta, 404 = modelo removido, 413 = pedido maior que o limite por minuto deste
   * modelo (recusado antes de processar, sem cobrança), 429 = limite, 5xx = indisponível.
   */
  get retryable(): boolean {
    return (
      this.status === 0 ||
      this.status === 404 ||
      this.status === 413 ||
      this.status === 429 ||
      this.status >= 500
    );
  }

  /** O provedor inteiro está com problema (não só um modelo ou um pedido grande). */
  get providerDown(): boolean {
    return this.retryable && this.status !== 404 && this.status !== 413;
  }
}

async function readChatStream(
  response: Response,
  model: string,
  messages: AiChatRequest['messages'],
): Promise<AiChatResponse> {
  if (!response.body)
    throw new Error('AI provider returned an invalid chat response');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let content = '';
  let finishReason = 'unknown';
  let usage: ChatStreamChunk['usage'];

  const consume = (line: string) => {
    const event = line.trim();
    if (!event.startsWith('data:')) return;
    const data = event.slice(5).trim();
    if (!data || data === '[DONE]') return;

    let chunk: ChatStreamChunk;
    try {
      chunk = JSON.parse(data) as ChatStreamChunk;
    } catch {
      throw new Error('AI provider returned an invalid chat stream');
    }
    const choice = chunk.choices?.[0];
    if (typeof choice?.delta?.content === 'string')
      content += choice.delta.content;
    if (typeof choice?.finish_reason === 'string')
      finishReason = choice.finish_reason;
    const reported = chunk.usage ?? chunk.x_groq?.usage;
    if (reported) usage = reported;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? '';
      for (const line of lines) consume(line);
      if (done) break;
    }
    if (pending) consume(pending);
  } finally {
    reader.releaseLock();
  }

  if (!content)
    throw new Error('AI provider returned an invalid chat response');
  // Sem `usage` no stream a cota não pode ficar em zero (BR-AI-003): estima.
  const promptTokens =
    positiveNumber(usage?.prompt_tokens) ??
    estimateTokens(...messages.map((message) => message.content));
  const completionTokens =
    positiveNumber(usage?.completion_tokens) ?? estimateTokens(content);
  return {
    // O id pedido (não o eco do stream) é o que casa com o catálogo e a cobrança.
    model,
    content,
    finishReason,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    },
  };
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/** Com imagem, o formato OpenAI pede `content` em partes (texto + image_url). */
function toWireMessage(message: AiMessage) {
  if (!message.images?.length)
    return { role: message.role, content: message.content };
  return {
    role: message.role,
    content: [
      { type: 'text', text: message.content },
      ...message.images.map((url) => ({
        type: 'image_url',
        image_url: { url },
      })),
    ],
  };
}
