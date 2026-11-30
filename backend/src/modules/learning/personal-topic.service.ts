import { Logger } from '@nestjs/common';
import { effectiveImportStatus } from '../../core/content/content-import.js';
import {
  PersonalRuleError,
  assertCanAddContent,
  assertCanPersonalize,
  assertCanRetryResearch,
  buildMaterial,
  effectiveResearch,
  newTitles,
  normalizeContentName,
  PERSONAL_CONTENT_DEFAULT_NAME,
  personalContentLimit,
  prerequisitePrompt,
  validatePrerequisites,
  webResearchLimit,
} from '../../core/content/personal-topic.js';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ContentImportRepository } from '../../core/ports/content-import-repository.js';
import type {
  PersonalTopicDetail,
  PersonalTopicRecord,
  PersonalTopicRepository,
} from '../../core/ports/personal-topic-repository.js';
import type { WebResearcher } from '../../core/ports/web-researcher.js';
import {
  applySessionOutcome,
  isReviewDue,
  type Confidence,
} from '../../core/study/topic-progress.js';
import type { AiUsageService } from '../ai/ai-usage.service.js';
import { StudentLearningError } from './student-learning.service.js';

type Background = (task: () => Promise<void>) => void;
type Planner = { provider: AiProvider; usage: AiUsageService };

const RESEARCH_PARALLEL = 2;

/**
 * Assuntos pessoais, Fase 1 (BR-PERSONAL-001 a 005): o que o catálogo não tem vira estudo
 * privado do aluno, sem pontos de rank. A pesquisa na web e a ordem sugerida pela IA rodam
 * em segundo plano neste processo e nunca bloqueiam nem decidem nada sozinhas.
 * shortcut: sem fila externa; com mais de uma réplica da API, mover `finish` para um worker.
 */
export class PersonalTopicService {
  private readonly logger = new Logger(PersonalTopicService.name);

  constructor(
    private readonly repository: PersonalTopicRepository | null,
    private readonly imports: ContentImportRepository | null,
    private readonly researcher: WebResearcher | null,
    private readonly planner: Planner | null,
    private readonly background: Background = (task) => void task(),
  ) {}

  /** A tela só oferece a pesquisa quando ela existe. */
  get researchAvailable(): boolean {
    return this.researcher !== null;
  }

  async list(account: AuthAccount) {
    const repository = this.required();
    const [topics, usage, budgetLeft, contents] = await Promise.all([
      repository.list(account.id, account.role),
      repository.usage(account.id, account.role),
      repository.researchBudgetLeft(account.id, account.role),
      repository.contents(account.id, account.role),
    ]);
    const researchLimit = researchLimitOf(account);
    // O que resta é o menor entre o plano da conta e o teto global do mês (todas as contas).
    const planLeft =
      researchLimit === null
        ? Infinity
        : Math.max(0, researchLimit - usage.researchThisMonth);
    const left =
      budgetLeft === null ? planLeft : Math.min(planLeft, budgetLeft);
    // Sem teto nenhum (ADMIN e sem teto global): `null` na resposta.
    const researchLeft = Number.isFinite(left) ? left : null;
    return {
      researchAvailable: this.researchAvailable && (budgetLeft ?? 1) > 0,
      // Acabou o teto de todas as contas (não é o plano do aluno): a tela explica o motivo.
      researchPaused:
        this.researchAvailable && budgetLeft !== null && budgetLeft <= 0,
      researchLimit,
      researchLeft,
      contentLimit: personalContentLimit(account.plan, account.role),
      contents: contents.map(({ importId, name }) => ({
        importId,
        name: name ?? PERSONAL_CONTENT_DEFAULT_NAME,
      })),
      items: topics.map((topic) => view(topic, topics)),
    };
  }

  async get(account: AuthAccount, id: string) {
    const topics = await this.required().list(account.id, account.role);
    const topic = await this.required().get(account.id, account.role, id);
    if (!topic)
      throw new StudentLearningError('NOT_FOUND', 'Assunto não encontrado.');
    return { ...view(topic, topics), material: topic.material };
  }

  /**
   * BR-PERSONAL-006: sessão de estudo pela mesma regra do catálogo. Só autoavaliação (sem
   * questões) limita o domínio; com o placar das questões pode chegar a "Dominado". Fica fora
   * de learning.topic_progress: não conta no rank. `sessionKey` repetida não aplica de novo.
   */
  async study(
    account: AuthAccount,
    id: string,
    session: {
      confidence: Confidence;
      correct?: number;
      total?: number;
      guessed?: number;
      sessionKey?: string;
    },
  ) {
    const repository = this.required();
    const progress = await repository.updateProgress(
      account.id,
      account.role,
      id,
      (current) =>
        applySessionOutcome(current, {
          topicId: id,
          completedAt: new Date().toISOString(),
          correct: session.correct ?? 0,
          total: session.total ?? 0,
          guessed: session.guessed ?? 0,
          confidence: session.confidence,
        }),
      session.sessionKey,
    );
    const topics = await repository.list(account.id, account.role);
    const topic = topics.find((t) => t.id === id);
    if (!progress || !topic)
      throw new StudentLearningError('NOT_FOUND', 'Assunto não encontrado.');
    return view({ ...topic, progress }, topics);
  }

  async renameContent(account: AuthAccount, importId: string, raw: unknown) {
    const name = normalizeContentName(raw);
    if (!name)
      throw new PersonalRuleError(
        'PERSONAL_NAME_INVALID',
        'O nome deve ter de 1 a 60 caracteres.',
      );
    if (
      !(await this.required().renameContent(
        account.id,
        account.role,
        importId,
        name,
      ))
    )
      throw new StudentLearningError('NOT_FOUND', 'Conteúdo não encontrado.');
    return { importId, name };
  }

  async remove(account: AuthAccount, id: string) {
    if (!(await this.required().remove(account.id, account.role, id))) {
      throw new StudentLearningError('NOT_FOUND', 'Assunto não encontrado.');
    }
  }

  /** Transforma os títulos sem correspondência de uma importação em assuntos pessoais. */
  async personalize(account: AuthAccount, importId: string, research: boolean) {
    const repository = this.required();
    const record = await this.imports?.find(account.id, account.role, importId);
    if (!record)
      throw new StudentLearningError('NOT_FOUND', 'Importação não encontrada.');
    const status = effectiveImportStatus(
      record.status,
      record.updatedAt,
      new Date(),
    );
    if (status !== 'ANALISADA' && status !== 'APLICADA') {
      throw new PersonalRuleError(
        'PERSONAL_NOT_READY',
        'Esta importação ainda não está pronta.',
      );
    }
    if (research && !this.researcher) {
      throw new PersonalRuleError(
        'RESEARCH_UNAVAILABLE',
        'A pesquisa na web está indisponível agora. Adicione sem pesquisar.',
      );
    }
    const existing = await repository.list(account.id, account.role);
    const titles = newTitles(
      record.unmatched,
      existing.map(({ title }) => title),
    );
    const created = await repository.create(
      account.id,
      account.role,
      { importId, titles, research },
      (usage, adding) => {
        // Sem assunto novo, quem responde é "nada para adicionar", não o limite de documentos.
        if (adding > 0) {
          assertCanAddContent({
            contentImportIds: usage.contentImportIds,
            importId,
            limit: personalContentLimit(account.plan, account.role) ?? Infinity,
          });
        }
        assertCanPersonalize({
          ...usage,
          adding,
          research,
          researchLimit: researchLimitOf(account) ?? Infinity,
        });
      },
    );
    this.background(() => this.finish(account, created, research));
    return {
      created: created.length,
      items: created.map(({ id, title }) => ({ id, title })),
    };
  }

  /** Tenta de novo a pesquisa que falhou; conta como mais uma pesquisa do mês. */
  async retryResearch(account: AuthAccount, id: string) {
    const repository = this.required();
    if (!this.researcher) {
      throw new PersonalRuleError(
        'RESEARCH_UNAVAILABLE',
        'A pesquisa na web está indisponível agora.',
      );
    }
    const topic = await repository.retryResearch(
      account.id,
      account.role,
      id,
      (usage, current) =>
        assertCanRetryResearch({
          state: effectiveResearch(
            current.research,
            current.researchedAt,
            new Date(),
          ),
          researchThisMonth: usage.researchThisMonth,
          researchLimit: researchLimitOf(account) ?? Infinity,
        }),
    );
    if (!topic)
      throw new StudentLearningError('NOT_FOUND', 'Assunto não encontrado.');
    this.background(() => this.researchAll(account, [topic]));
    return { id: topic.id, title: topic.title };
  }

  async finish(
    account: AuthAccount,
    created: readonly { id: string; title: string }[],
    research: boolean,
  ): Promise<void> {
    if (research) await this.researchAll(account, created);
    await this.suggestOrder(account).catch((error: unknown) =>
      this.logger.warn(
        `ordem sugerida indisponível: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      ),
    );
  }

  private async researchAll(
    account: AuthAccount,
    created: readonly { id: string; title: string }[],
  ): Promise<void> {
    const repository = this.required();
    const queue = [...created];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const state = await this.researchOne(next.title);
        // Falha do provedor não é culpa do aluno: a pesquisa volta para a cota do mês.
        if (state.research === 'FAILED') {
          await repository
            .refundResearch(account.id, account.role, researchLimitOf(account))
            .catch((error: unknown) =>
              this.logger.error(
                `falha ao devolver a pesquisa: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
              ),
            );
        }
        await repository
          .saveResearch(account.id, account.role, next.id, state)
          .catch((error: unknown) =>
            this.logger.error(
              `falha ao salvar a pesquisa ${next!.id}: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
            ),
          );
      }
    };
    await Promise.all(Array.from({ length: RESEARCH_PARALLEL }, worker));
  }

  private async researchOne(title: string) {
    try {
      const results = await this.researcher!.search(
        `${title} explicação conteúdo didático`,
      );
      const built = buildMaterial(results);
      return built
        ? { research: 'READY' as const, ...built }
        : { research: 'NO_RESULT' as const };
    } catch (error) {
      this.logger.warn(
        `pesquisa falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      return { research: 'FAILED' as const };
    }
  }

  /** BR-PERSONAL-004: uma chamada com só os títulos; falha ou cota esgotada não atrapalham. */
  private async suggestOrder(account: AuthAccount): Promise<void> {
    if (!this.planner) return;
    const repository = this.required();
    const topics = await repository.list(account.id, account.role);
    if (topics.length < 2) return;
    const status = await this.planner.usage.status(account, 'learning.plan');
    if (!status.allowed) return;
    // Reserva atômica e devolução em falha, como no tutor.
    const reservation = await this.planner.usage.reserve(
      account,
      'learning.plan',
    );
    let response;
    try {
      const startedAt = Date.now();
      response = await this.planner.provider.chat({
        messages: prerequisitePrompt(topics.map(({ title }) => title)),
        temperature: 0,
        maxOutputTokens: 400,
      });
      await this.planner.usage.record(account, reservation, {
        model: response.model,
        operation: 'learning.plan',
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
    } catch (error) {
      await this.planner.usage.release(account, reservation);
      throw error;
    }
    const prerequisites = validatePrerequisites(
      topics.map(({ id, title }) => ({ id, title })),
      response.content,
    );
    await repository.savePrerequisites(account.id, account.role, prerequisites);
  }

  private required(): PersonalTopicRepository {
    if (!this.repository) {
      throw new StudentLearningError(
        'UNAVAILABLE',
        'Os assuntos pessoais exigem o banco de dados.',
      );
    }
    return this.repository;
  }
}

/** BR-PERSONAL-003: o teto mensal de pesquisas é do plano da conta (no beta, o do Pro). */
/** `null` = sem teto do plano (ADMIN); nas contas, comparar com Infinity. */
function researchLimitOf(account: AuthAccount): number | null {
  return webResearchLimit(account.plan, account.role);
}

function view(
  topic: PersonalTopicRecord | PersonalTopicDetail,
  all: readonly PersonalTopicRecord[],
) {
  const titleOf = new Map(all.map((t) => [t.id, t.title]));
  const now = new Date();
  return {
    id: topic.id,
    importId: topic.importId,
    title: topic.title,
    position: topic.position,
    research: effectiveResearch(topic.research, topic.researchedAt, now),
    sources: topic.sources,
    hasMaterial: topic.hasMaterial,
    status: topic.progress.status,
    mastery: topic.progress.mastery,
    sessions: topic.progress.sessions,
    reviewStage: topic.progress.reviewStage,
    lastStudiedAt: topic.progress.lastStudiedAt,
    nextReviewAt: topic.progress.nextReviewAt,
    reviewDue: isReviewDue(topic.progress, now.toISOString()),
    // Só aconselha: o aluno estuda na ordem que quiser (BR-PERSONAL-004).
    prerequisites: topic.prerequisiteIds
      .map((id) => ({ id, title: titleOf.get(id) }))
      .filter((p): p is { id: string; title: string } => p.title !== undefined),
    createdAt: topic.createdAt,
  };
}
