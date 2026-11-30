export type AiRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiRole;
  content: string;
  /** Imagens em data URL (só modelos com visão; BR-AI-015). */
  images?: readonly string[];
}

export interface AiChatRequest {
  messages: readonly AiMessage[];
  temperature: number;
  maxOutputTokens: number;
  /** Ordem de tentativa (ver core/ai/model-catalog). Vazio = modelo padrão da config. */
  models?: readonly string[];
  /**
   * Pouco raciocínio antes de responder: em entrada longa, o modelo de raciocínio pode gastar
   * todo o teto de saída pensando e não responder nada. Só vale onde o modelo aceita.
   */
  reasoning?: 'low';
}

export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiChatResponse {
  model: string;
  content: string;
  finishReason: string;
  usage: AiUsage;
}

export interface AiModel {
  id: string;
}

export interface AiProvider {
  health(): Promise<boolean>;
  listModels(): Promise<AiModel[]>;
  chat(request: AiChatRequest): Promise<AiChatResponse>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');
