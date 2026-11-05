export type AiRole = 'system' | 'user' | 'assistant';

export interface AiMessage {
  role: AiRole;
  content: string;
}

export interface AiChatRequest {
  messages: readonly AiMessage[];
  temperature: number;
  maxOutputTokens: number;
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
