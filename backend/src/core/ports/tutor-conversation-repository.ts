import type { AccountRole } from './auth-repository.js';
import type { ConversationTurn } from '../tutor/conversation-window.js';
import type { ConversationSummary } from '../tutor/conversation-compaction.js';

export interface TutorConversationSummary {
  id: string;
  title: string;
  context: { topicId?: string; topic: string; discipline: string } | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TutorConversationMessage extends ConversationTurn {
  id: string;
  createdAt: string;
}

export interface TutorConversationRepository {
  list(
    userId: string,
    role: AccountRole,
    organizationId: string,
  ): Promise<TutorConversationSummary[]>;
  create(
    userId: string,
    role: AccountRole,
    organizationId: string,
    input: { title: string; context?: TutorConversationSummary['context'] },
  ): Promise<TutorConversationSummary>;
  history(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<TutorConversationMessage[] | null>;
  saveExchange(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    input: {
      user: string;
      assistant: string;
      model?: string;
      finishReason?: string;
    },
  ): Promise<{
    user: TutorConversationMessage;
    assistant: TutorConversationMessage;
  }>;
  /** Resumo acumulado (BR-AI-011); null se a conversa não tem resumo ou não é do usuário. */
  summary(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<ConversationSummary | null>;
  /** Grava só se ninguém compactou antes (`previousCovers` ainda é o atual). */
  saveSummary(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    summary: ConversationSummary,
    previousCovers: number,
  ): Promise<boolean>;
  rename(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    title: string,
  ): Promise<boolean>;
  archive(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
    archived: boolean,
  ): Promise<boolean>;
  remove(
    userId: string,
    role: AccountRole,
    organizationId: string,
    conversationId: string,
  ): Promise<boolean>;
}

export const TUTOR_CONVERSATION_REPOSITORY = Symbol(
  'TUTOR_CONVERSATION_REPOSITORY',
);
