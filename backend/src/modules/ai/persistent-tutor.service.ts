import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { TutorConversationRepository } from '../../core/ports/tutor-conversation-repository.js';
import type { TutorContext, TutorService } from './tutor.service.js';
import type { OrganizationMembership } from '../../core/ports/organization-repository.js';
import type { AgentDocumentService } from '../agent/agent-document.service.js';
import type { AgentMemoryRepository } from '../../core/ports/agent-memory-repository.js';
import type { ConversationTurn } from '../../core/tutor/conversation-window.js';
import type { KnowledgeExcerpt } from '../../core/ports/knowledge-repository.js';
import { planCompaction } from '../../core/tutor/conversation-compaction.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';
import {
  AiQuotaExceededException,
  type AiUsageService,
} from './ai-usage.service.js';
import type { ContextBlock } from '../../core/tutor/prompt-context.js';
import type { TutorContextService } from './tutor-context.service.js';
import type { PersonalTopicRepository } from '../../core/ports/personal-topic-repository.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

/** shortcut: corte fixo do material no prompt (inferência em CPU); subir quando houver GPU. */
const MATERIAL_PROMPT_MAX = 4_000;
const PERSONAL_PREFIX = 'personal:';
import {
  withAttachmentLimit,
  type AiQuotaStatus,
} from '../../core/subscription/ai-usage-quota.js';
import { estimateTokens } from '../../core/tutor/token-estimate.js';

export class ConversationLimitException extends HttpException {
  constructor(readonly limit: number) {
    super(
      {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONVERSATION_LIMIT_REACHED',
        message: `Seu plano guarda até ${limit} conversas. Exclua uma conversa para começar outra.`,
        limit,
      },
      HttpStatus.CONFLICT,
    );
  }
}

export class PersistentTutorService {
  private readonly logger = new Logger(PersistentTutorService.name);

  constructor(
    private readonly repository: TutorConversationRepository | null,
    private readonly tutor: TutorService,
    private readonly usage: AiUsageService,
    private readonly documents: AgentDocumentService | null = null,
    private readonly memories: AgentMemoryRepository | null = null,
    private readonly personal: Pick<
      PersonalTopicRepository,
      'get'
    > | null = null,
    private readonly context: Pick<TutorContextService, 'blocks'> | null = null,
  ) {}

  list(account: AuthAccount, organization: OrganizationMembership) {
    return this.required().list(account.id, account.role, organization.id);
  }

  async create(
    account: AuthAccount,
    organization: OrganizationMembership,
    input: { title: string; context?: TutorContext & { topicId?: string } },
  ) {
    const limit = PLAN_CATALOG[account.plan].limits.conversationHistory;
    const saved = await this.list(account, organization);
    if (saved.length >= limit) {
      throw new ConversationLimitException(limit);
    }
    return this.required().create(
      account.id,
      account.role,
      organization.id,
      input,
    );
  }

  history(
    account: AuthAccount,
    organization: OrganizationMembership,
    conversationId: string,
  ) {
    return this.required().history(
      account.id,
      account.role,
      organization.id,
      conversationId,
    );
  }

  async send(
    account: AuthAccount,
    organization: OrganizationMembership,
    authSessionId: string,
    conversationId: string,
    message: string,
    context?: TutorContext & { topicId?: string },
    models?: readonly string[],
    /** Trecho da página já sanitizado no controller (BR-AI-013); só vai ao prompt, não ao histórico. */
    selection?: string,
    /** Chave da tela aberta (rota); só vale se estiver em APP_PAGES (BR-AI-014). */
    page?: string,
    /** Anexo do aluno já limpo no controller (BR-AI-015); só vai ao prompt, não ao histórico. */
    attachment?: { name: string; text: string },
  ) {
    const repository = this.required();
    const history = await repository.history(
      account.id,
      account.role,
      organization.id,
      conversationId,
    );
    if (!history) throw new Error('conversation not found');
    const reservation = await this.usage.reserve(account);
    try {
      if (attachment) {
        const limited = withAttachmentLimit(
          reservation.before,
          estimateTokens(attachment.text),
        );
        if (!limited.allowed) throw new AiQuotaExceededException(limited);
      }
      const material = await this.studentMaterial(account, context?.topicId);
      const turns = history.map(({ role, content }) => ({ role, content }));
      const compacted = await this.compact(
        account,
        organization,
        conversationId,
        turns,
        reservation.before,
        models,
      );
      const startedAt = Date.now();
      const response = await this.tutor.reply({
        message,
        history: turns,
        ...(compacted.summary ? { summary: compacted.summary } : {}),
        // Só tópico, disciplina e o material lido do banco: `topicId` não vai ao prompt.
        context: context && {
          topic: context.topic,
          discipline: context.discipline,
          ...(material ? { material } : {}),
        },
        maxResponseChars: PLAN_CATALOG[account.plan].limits.aiResponseMaxChars,
        ...(models ? { models } : {}),
        ...(selection ? { selection } : {}),
        ...(attachment ? { attachment } : {}),
        contextBlocks: await this.contextBlocks(
          account,
          page,
          context?.topicId,
        ),
        excerpts: await this.ragExcerpts(
          account,
          organization,
          authSessionId,
          message,
        ),
        memories: await this.memoryFacts(account, organization, message),
      });
      const messages = await repository.saveExchange(
        account.id,
        account.role,
        organization.id,
        conversationId,
        {
          user: message,
          assistant: response.content,
          model: response.model,
          finishReason: response.finishReason,
        },
      );
      const quota = await this.usage.record(
        account,
        { ...reservation, before: compacted.before },
        {
          conversationId,
          model: response.model,
          operation: 'tutor.chat',
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
          latencyMs: Date.now() - startedAt,
        },
      );
      return { conversationId, ...response, messages, quota };
    } catch (error) {
      await this.usage.release(account, reservation);
      throw error;
    }
  }

  rename(
    account: AuthAccount,
    organization: OrganizationMembership,
    conversationId: string,
    title: string,
  ) {
    return this.required().rename(
      account.id,
      account.role,
      organization.id,
      conversationId,
      title,
    );
  }

  archive(
    account: AuthAccount,
    organization: OrganizationMembership,
    conversationId: string,
    archived: boolean,
  ) {
    return this.required().archive(
      account.id,
      account.role,
      organization.id,
      conversationId,
      archived,
    );
  }

  remove(
    account: AuthAccount,
    organization: OrganizationMembership,
    conversationId: string,
  ) {
    return this.required().remove(
      account.id,
      account.role,
      organization.id,
      conversationId,
    );
  }

  /**
   * BR-AI-011: quando mensagens suficientes saem da janela, viram resumo. O resumo
   * gasta tokens reais (evento `tutor.compact`); se falhar, a resposta segue com o anterior.
   */
  private async compact(
    account: AuthAccount,
    organization: OrganizationMembership,
    conversationId: string,
    turns: ConversationTurn[],
    before: AiQuotaStatus,
    models?: readonly string[],
  ): Promise<{ summary: string | undefined; before: AiQuotaStatus }> {
    const repository = this.required();
    const current = await repository.summary(
      account.id,
      account.role,
      organization.id,
      conversationId,
    );
    const plan = planCompaction(turns, current);
    if (!plan.toSummarize) return { summary: current?.content, before };

    const startedAt = Date.now();
    let result: Awaited<ReturnType<TutorService['summarize']>>;
    try {
      result = await this.tutor.summarize(
        current?.content ?? null,
        plan.toSummarize,
        models,
      );
    } catch (error) {
      this.logger.warn(`resumo da conversa falhou: ${errorMessage(error)}`);
      return { summary: current?.content, before };
    }
    const after = await this.usage.record(
      account,
      { id: null, before },
      {
        conversationId,
        model: result.model,
        operation: 'tutor.compact',
        promptTokens: result.usage.promptTokens,
        completionTokens: result.usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      },
    );
    try {
      await repository.saveSummary(
        account.id,
        account.role,
        organization.id,
        conversationId,
        { content: result.content, covers: plan.covers },
        current?.covers ?? 0,
      );
    } catch (error) {
      this.logger.warn(`falha ao salvar resumo: ${errorMessage(error)}`);
    }
    return { summary: result.content, before: after };
  }

  private required(): TutorConversationRepository {
    if (!this.repository)
      throw new Error('persistent tutor requires DATABASE_URL');
    return this.repository;
  }

  /** BR-AI-014: estudante, progresso, trilha, assunto, tela e data (TutorContextService). */
  private async contextBlocks(
    account: AuthAccount,
    page: string | undefined,
    topicId: string | undefined,
  ): Promise<ContextBlock[]> {
    if (!this.context) return [];
    try {
      return await this.context.blocks(account, {
        ...(page ? { page } : {}),
        ...(topicId ? { topicId } : {}),
      });
    } catch (error) {
      this.logger.warn(
        `contexto do tutor indisponível: ${errorMessage(error)}`,
      );
      return [];
    }
  }

  /**
   * BR-PERSONAL-006: conversa aberta num assunto pessoal leva o material da web ao tutor.
   * O material vem do banco (RLS do dono), nunca do corpo da requisição.
   */
  private async studentMaterial(
    account: AuthAccount,
    topicId: string | undefined,
  ): Promise<string | undefined> {
    if (!this.personal || !topicId?.startsWith(PERSONAL_PREFIX)) return;
    const id = topicId.slice(PERSONAL_PREFIX.length);
    if (!UUID_PATTERN.test(id)) return;
    const topic = await this.personal.get(account.id, account.role, id);
    // Também na leitura: material gravado antes do filtro de `<`/`>` no Core.
    return (
      topic?.material?.slice(0, MATERIAL_PROMPT_MAX).replace(/[<>]/g, ' ') ||
      undefined
    );
  }

  /**
   * O apex-rag só recupera (Fase 4): o prompt e o modelo ficam no roteador do backend,
   * que respeita a escolha de modelo e cobra o uso real. Sem RAG, segue sem os trechos.
   * O escopo vem do backend: só documentos PRIVATE do aluno ou compartilhados
   * aprovados (BR-CONTENT-008). É material do aluno, não fonte oficial.
   */
  private async ragExcerpts(
    account: AuthAccount,
    organization: OrganizationMembership,
    authSessionId: string,
    message: string,
  ): Promise<KnowledgeExcerpt[]> {
    if (!this.documents) return [];
    try {
      const { sources } = await this.documents.retrieve(
        account,
        organization,
        authSessionId,
        message.slice(0, 1_000),
        4,
      );
      // Caminho e id do arquivo ficam fora: o modelo só vê "Material N".
      return (sources ?? []).map((source, index) => ({
        chunkId: `rag-${index + 1}`,
        title: `Material do aluno ${index + 1}${source.page ? `, página ${source.page}` : ''}`,
        sourceUrl: '',
        body: String(source.text ?? '').slice(0, 900),
      }));
    } catch (error) {
      this.logger.warn(`recuperação no RAG falhou: ${errorMessage(error)}`);
      return [];
    }
  }

  private async memoryFacts(
    account: AuthAccount,
    organization: OrganizationMembership,
    message: string,
  ): Promise<string[]> {
    if (!this.memories) return [];
    const memories = await this.memories.list({
      userId: account.id,
      accountRole: account.role,
      organizationId: organization.id,
      query: message.slice(0, 200),
    });
    return memories.map((memory) => memory.content);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'erro desconhecido';
}
