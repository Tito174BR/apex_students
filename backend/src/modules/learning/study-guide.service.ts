import {
  BadRequestException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { validateFeedback } from '../../core/feedback/feedback.js';
import {
  SCREENSHOT_MAX_BYTES,
  detectScreenshot,
  screenshotKey,
} from '../../core/feedback/screenshot.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { AiProvider } from '../../core/ports/ai-provider.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { FeedbackRepository } from '../../core/ports/feedback-repository.js';
import type { KnowledgeRepository } from '../../core/ports/knowledge-repository.js';
import type {
  StudyQuizRecord,
  StudyQuizRepository,
} from '../../core/ports/study-quiz-repository.js';
import type { SharedStudyRepository } from '../../core/ports/shared-study-repository.js';
import { isUuid } from '../../core/shared/uuid.js';
import type { SessionTopicRef } from '../../core/study/session-plan.js';
import {
  REPORT_COMMENT_MAX,
  REPORT_REASONS,
  gradeQuiz,
  POOL_CAP,
  QUIZ_MAX,
  QUIZ_REUSED,
  QUIZ_TARGET,
  lessonPagesPrompt,
  orderLessonPages,
  parseLessonPages,
  parseQuiz,
  pickQuiz,
  quizPrompt,
  reportMessage,
  reportPageMessage,
  REPORT_RECALL_MAX,
  shuffleOptions,
  topicKey,
  type GeneratedLesson,
  type MaterialExcerpt,
  type OptionKey,
  type QuizResult,
  type ReportReason,
  type StudyQuestion,
} from '../../core/study/study-quiz.js';
import type { AiUsageService } from '../ai/ai-usage.service.js';
import {
  HeartsEmptyException,
  type QuestionHeartsService,
} from '../ai/question-hearts.service.js';
import type { PersonalStudyMaterialService } from './personal-study-material.service.js';
import type { StudyTimeService } from './study-time.service.js';

/** Quantos questionários recentes do assunto o sorteio evita repetir (estudo guiado e blocos de prática). */
const RECENT_QUIZZES = 4;

type Operation = 'learning.diagnostic' | 'learning.assist';
interface Generated {
  content: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

/** Visão do questionário para o aluno: sem gabarito nem explicação. */
function publicQuestions(questions: readonly StudyQuestion[]) {
  return questions.map(({ id, prompt, options }) => ({ id, prompt, options }));
}

/** Aula em páginas para o aluno: pontos fracos primeiro; as perguntas finais vão sem gabarito. */
function lessonView(record: StudyQuizRecord) {
  if (!record.lessonPages || !record.checks) return null;
  const weak = record.answers
    ? gradeQuiz(record.questions, record.answers).weak
    : [];
  return {
    pages: orderLessonPages(record.lessonPages, weak),
    checks: publicQuestions(record.checks),
    checksResult: record.checkAnswers
      ? gradeQuiz(record.checks, record.checkAnswers)
      : null,
  };
}

/**
 * Estudo guiado (BR-STUDY-013): questionário de 5 a 10 perguntas gerado pela IA a partir do
 * material do assunto, correção no servidor e aula que começa pelo que o aluno errou.
 */
export class StudyGuideService {
  private readonly logger = new Logger(StudyGuideService.name);

  constructor(
    private readonly quizzes: StudyQuizRepository | null,
    private readonly provider: Pick<AiProvider, 'chat'>,
    private readonly usage: Pick<
      AiUsageService,
      'reserve' | 'record' | 'release'
    >,
    private readonly hearts: Pick<
      QuestionHeartsService,
      'spend' | 'refund' | 'status'
    >,
    private readonly personal: Pick<
      PersonalStudyMaterialService,
      'context' | 'title'
    >,
    private readonly knowledge: Pick<
      KnowledgeRepository,
      'searchApproved'
    > | null,
    private readonly feedback: FeedbackRepository | null,
    private readonly studyTime: Pick<StudyTimeService, 'assertCanStudy'>,
    private readonly storage: Pick<
      ObjectStorage,
      'put' | 'remove'
    > | null = null,
    private readonly shared: SharedStudyRepository | null = null,
    private readonly rng: () => number = Math.random,
  ) {}

  async createQuiz(
    account: AuthAccount,
    sessionId: string,
    input: {
      topic: SessionTopicRef;
      personalId: string | null;
      /** Bloco de questões da etapa 3: não leva a aula compartilhada (a revisão é gerada depois, curta). */
      practice?: boolean;
    },
  ) {
    const repository = this.required();
    await this.studyTime.assertCanStudy(account);
    // O título vem antes do material: com o banco compartilhado cheio, nem se lê o material.
    const catalog = input.personalId
      ? null
      : await this.catalogTopic(account, input.topic.id);
    const title = input.personalId
      ? await this.personal.title(account, input.personalId)
      : (catalog?.topic ?? input.topic.topic);
    if (!title) throw new NotFoundException('Assunto não encontrado.');
    const topic = catalog
      ? {
          id: input.topic.id,
          topic: catalog.topic,
          discipline: catalog.discipline,
        }
      : input.topic;
    // Banco compartilhado do assunto (BR-STUDY-013): com pelo menos 4 perguntas nele, o questionário
    // leva 4 já existentes (evitando as do anterior desta conta) e a IA escreve só as outras 4, que
    // entram no banco até ele chegar a 30; cheio, a IA não é mais chamada.
    const seen = await repository.recentPromptsForTopic(
      account.id,
      account.role,
      input.topic.id,
      RECENT_QUIZZES,
    );
    const shared = catalog
      ? await this.shared?.find(account.id, account.role, catalog.key)
      : null;
    const pool = shared?.questions ?? [];
    const reuse =
      pool.length < QUIZ_REUSED
        ? 0
        : pool.length < POOL_CAP
          ? QUIZ_REUSED
          : QUIZ_TARGET;
    const kept = reuse ? pickQuiz(pool, seen, this.rng, reuse) : [];
    const missing = QUIZ_TARGET - kept.length;
    let fresh: StudyQuestion[] = [];
    let generated: { quota: unknown } | null = null;
    if (missing > 0) {
      const { discipline, material } = await this.material(account, sessionId, {
        ...input,
        topic,
      });
      const subject = { topic: title, discipline };
      const avoid = [...new Set([...pool.map((q) => q.prompt), ...seen])];
      let lastError = '';
      const created = await this.generate(
        account,
        'learning.diagnostic',
        true,
        async () => {
          let promptTokens = 0;
          let completionTokens = 0;
          for (let attempt = 0; attempt < 2; attempt += 1) {
            const messages = quizPrompt(subject, material, missing, avoid);
            if (attempt > 0)
              messages.push({
                role: 'user' as const,
                content: `A resposta anterior foi rejeitada (${lastError}). Gere todo o JSON de novo, seguindo as regras.`,
              });
            const response = await this.provider.chat({
              messages,
              temperature: 0.4,
              maxOutputTokens: 3_500,
              reasoning: 'low',
            });
            promptTokens += response.usage.promptTokens;
            completionTokens += response.usage.completionTokens;
            try {
              return {
                questions: parseQuiz(response.content, 3, QUIZ_MAX),
                model: response.model,
                promptTokens,
                completionTokens,
                content: '',
              };
            } catch (error) {
              lastError =
                error instanceof Error ? error.message : 'resposta inválida';
            }
          }
          throw new Error(`invalid study quiz: ${lastError}`);
        },
      );
      generated = created;
      const known = new Set(
        avoid.map((p) => p.trim().toLocaleLowerCase('pt-BR')),
      );
      fresh = created.questions.filter(
        (q) => !known.has(q.prompt.trim().toLocaleLowerCase('pt-BR')),
      );
      if (catalog)
        await this.shared?.addQuestions(account.id, account.role, {
          topicKey: catalog.key,
          topicTitle: title,
          questions: fresh,
          cap: POOL_CAP,
        });
    }
    const questions = [...kept, ...fresh].map((q, index) => ({
      ...shuffleOptions(q, this.rng),
      id: `q${index + 1}`,
    }));
    const lesson =
      !input.practice && shared?.lessonPages && shared.checks
        ? {
            lessonPages: shared.lessonPages,
            checks: shared.checks.map((q) => shuffleOptions(q, this.rng)),
          }
        : {};
    const id = await repository.create(account.id, account.role, {
      topicId: input.topic.id,
      topicTitle: title,
      questions,
      ...lesson,
    });
    return {
      id,
      topic: title,
      questions: publicQuestions(questions),
      ...(generated ? { quota: generated.quota } : {}),
      reused: !generated,
      hearts: await this.hearts.status(account),
    };
  }

  /** Retoma o questionário (recarregar a página): perguntas e, se já respondeu, resultado e aula. */
  async getQuiz(account: AuthAccount, id: string) {
    const record = await this.find(account, id);
    return {
      id: record.id,
      topic: record.topicTitle,
      questions: publicQuestions(record.questions),
      result: record.answers
        ? gradeQuiz(record.questions, record.answers)
        : null,
      lesson: record.lesson,
      pages: lessonView(record)?.pages ?? null,
      checks: lessonView(record)?.checks ?? null,
      checksResult: lessonView(record)?.checksResult ?? null,
    };
  }

  async submitAnswers(
    account: AuthAccount,
    id: string,
    answers: unknown,
  ): Promise<QuizResult> {
    const record = await this.find(account, id);
    if (record.answers) return gradeQuiz(record.questions, record.answers);
    const clean = this.cleanAnswers(record.questions, answers);
    let result: QuizResult;
    try {
      result = gradeQuiz(record.questions, clean);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    await this.required().saveAnswers(account.id, account.role, id, clean);
    return result;
  }

  /**
   * Aula em páginas (5 a 8) com 3 perguntas finais, gerada uma vez e gravada: pedir de novo devolve a
   * mesma aula, com os pontos fracos do aluno primeiro. Aulas antigas (texto único) continuam.
   */
  async lesson(
    account: AuthAccount,
    sessionId: string,
    id: string,
    review = false,
  ) {
    const record = await this.find(account, id);
    if (!record.answers)
      throw new BadRequestException('Responda o questionário antes da aula.');
    const cached = lessonView(record);
    if (cached) return cached;
    if (record.lesson) return { content: record.lesson };
    const result = gradeQuiz(record.questions, record.answers);
    // Revisão rápida (bloco de questões): sem pontos fracos não há o que revisar nem IA a gastar.
    if (review && result.weak.length === 0)
      return { pages: [], checks: [], checksResult: null };
    await this.studyTime.assertCanStudy(account);
    const catalog = review
      ? null
      : await this.catalogTopic(account, record.topicId);
    const shared = catalog
      ? await this.shared?.find(account.id, account.role, catalog.key)
      : null;
    // Aula que outra conta já gerou para o assunto: copia, sem IA.
    if (shared?.lessonPages && shared.checks) {
      await this.required().saveLessonPages(account.id, account.role, id, {
        pages: shared.lessonPages,
        checks: shared.checks.map((q) => shuffleOptions(q, this.rng)),
      });
      const copied = lessonView(await this.find(account, id));
      if (!copied) throw new Error('lesson was not stored');
      return copied;
    }
    // A aula é de todas as contas: cobre todos os pontos do banco, os fracos desta conta primeiro.
    const concepts = [
      ...new Set(
        [...record.questions, ...(shared?.questions ?? [])].map(
          (q) => q.concept,
        ),
      ),
    ];
    const weak = new Set(result.weak.map((c) => c.toLocaleLowerCase('pt-BR')));
    const focus = {
      weak: result.weak,
      strong: review
        ? []
        : concepts.filter((c) => !weak.has(c.toLocaleLowerCase('pt-BR'))),
    };
    const personalId = record.topicId.startsWith('personal:')
      ? record.topicId.slice('personal:'.length)
      : null;
    const { title, discipline, material } = await this.material(
      account,
      sessionId,
      {
        topic: {
          id: record.topicId,
          topic: record.topicTitle,
          discipline: catalog?.discipline ?? '',
        },
        personalId,
      },
    );
    let lastError = '';
    const generated = await this.generate(
      account,
      'learning.assist',
      false,
      async () => {
        let promptTokens = 0;
        let completionTokens = 0;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const messages = lessonPagesPrompt(
            { topic: title, discipline },
            focus,
            material,
            review,
          );
          if (attempt > 0)
            messages.push({
              role: 'user' as const,
              content: `A resposta anterior foi rejeitada (${lastError}). Escreva a aula inteira de novo, no formato pedido.`,
            });
          const response = await this.provider.chat({
            messages,
            temperature: 0.4,
            maxOutputTokens: review ? 3_500 : 8_000,
            reasoning: 'low',
          });
          promptTokens += response.usage.promptTokens;
          completionTokens += response.usage.completionTokens;
          try {
            const lesson: GeneratedLesson = parseLessonPages(
              response.content,
              review,
            );
            return {
              lesson,
              content: '',
              model: response.model,
              promptTokens,
              completionTokens,
            };
          } catch (error) {
            lastError =
              error instanceof Error ? error.message : 'resposta inválida';
          }
        }
        throw new Error(`invalid study lesson: ${lastError}`);
      },
    );
    await this.required().saveLessonPages(account.id, account.role, id, {
      pages: generated.lesson.pages,
      checks: generated.lesson.checks.map((q) => shuffleOptions(q, this.rng)),
    });
    if (catalog)
      await this.shared?.saveLesson(account.id, account.role, catalog.key, {
        pages: generated.lesson.pages,
        checks: generated.lesson.checks,
      });
    // Devolve o que ficou gravado: se dois pedidos geraram juntos, os dois veem a mesma aula.
    const stored = lessonView(await this.find(account, id));
    if (!stored) throw new Error('lesson was not stored');
    return { ...stored, quota: generated.quota };
  }

  /** Correção das 3 perguntas finais da aula (uma vez só, como o questionário). */
  async submitChecks(
    account: AuthAccount,
    id: string,
    answers: unknown,
  ): Promise<QuizResult> {
    const record = await this.find(account, id);
    if (!record.checks || !record.lessonPages)
      throw new BadRequestException('A aula ainda não foi gerada.');
    if (record.checkAnswers)
      return gradeQuiz(record.checks, record.checkAnswers);
    const clean = this.cleanAnswers(record.checks, answers);
    let result: QuizResult;
    try {
      result = gradeQuiz(record.checks, clean);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    await this.required().saveCheckAnswers(account.id, account.role, id, clean);
    return result;
  }

  private cleanAnswers(
    questions: readonly StudyQuestion[],
    answers: unknown,
  ): Record<string, string> {
    if (
      typeof answers !== 'object' ||
      answers === null ||
      Array.isArray(answers)
    )
      throw new BadRequestException('answers must be an object');
    const clean: Record<string, string> = {};
    for (const q of questions) {
      const value = (answers as Record<string, unknown>)[q.id];
      if (value !== undefined) {
        if (typeof value !== 'string')
          throw new BadRequestException('invalid answer');
        clean[q.id] = value;
      }
    }
    return clean;
  }

  /** O aluno tem direito de dizer que uma questão está errada: vira feedback `bug` para a equipe. */
  async report(
    account: AuthAccount,
    id: string,
    questionId: string,
    body: { reason?: unknown; comment?: unknown; recall?: unknown },
    userAgent: string | null,
    screenshot: { buffer: Buffer } | null = null,
  ) {
    if (!this.feedback)
      throw new ServiceUnavailableException(
        'O reporte exige o banco de dados.',
      );
    const reason = body.reason as ReportReason;
    if (!(reason in REPORT_REASONS))
      throw new BadRequestException('Escolha o motivo.');
    const comment =
      typeof body.comment === 'string'
        ? body.comment.trim().slice(0, REPORT_COMMENT_MAX)
        : '';
    const record = await this.find(account, id);
    const feedback = validateFeedback({
      category: 'bug',
      message: this.reportText(
        record,
        questionId,
        reason,
        comment,
        body.recall,
      ),
      page: '/aprender',
    });
    // Captura de tela opcional: o tipo vem do conteúdo, o arquivo vai para o armazenamento e o
    // banco guarda só a chave. Se o banco falhar depois, o arquivo é apagado (sem órfão).
    let stored: { key: string; contentType: string } | undefined;
    if (screenshot) {
      const bytes = screenshot.buffer;
      const image = detectScreenshot(bytes);
      if (bytes.length === 0 || bytes.length > SCREENSHOT_MAX_BYTES || !image)
        throw new BadRequestException(
          'A captura de tela deve ser PNG, JPEG ou WEBP de até 2 MB.',
        );
      if (!this.storage)
        throw new ServiceUnavailableException(
          'Não foi possível anexar a captura agora. Envie o reporte sem ela.',
        );
      const key = screenshotKey(account.id, randomUUID(), image);
      await this.storage.put(key, bytes, image.contentType);
      stored = { key, contentType: image.contentType };
    }
    try {
      const saved = await this.feedback.create(
        account.id,
        account.role,
        feedback,
        userAgent,
        stored,
      );
      return { ok: true as const, id: saved.id };
    } catch (error) {
      if (stored) await this.storage?.remove(stored.key).catch(() => undefined);
      throw error;
    }
  }

  private reportText(
    record: StudyQuizRecord,
    targetId: string,
    reason: ReportReason,
    comment: string,
    recall: unknown,
  ): string {
    if (targetId.startsWith('p')) {
      const page = record.lessonPages?.[Number(targetId.slice(1))];
      if (!page) throw new NotFoundException('Página não encontrada.');
      return reportPageMessage({
        topic: record.topicTitle,
        page,
        recall:
          typeof recall === 'string'
            ? recall.trim().slice(0, REPORT_RECALL_MAX)
            : '',
        reason,
        comment,
      });
    }
    const question = record.questions.find((q) => q.id === targetId);
    if (!question) throw new NotFoundException('Questão não encontrada.');
    const chosen = record.answers?.[targetId];
    return reportMessage({
      topic: record.topicTitle,
      question,
      chosenKey: (['A', 'B', 'C', 'D'] as string[]).includes(chosen ?? '')
        ? (chosen as OptionKey)
        : null,
      reason,
      comment,
    });
  }

  private required(): StudyQuizRepository {
    if (!this.quizzes)
      throw new ServiceUnavailableException(
        'O estudo guiado exige o banco de dados.',
      );
    return this.quizzes;
  }

  private async find(
    account: AuthAccount,
    id: string,
  ): Promise<StudyQuizRecord> {
    const record = await this.required().find(account.id, account.role, id);
    if (!record) throw new NotFoundException('Questionário não encontrado.');
    return record;
  }

  /** Material do assunto: do aluno (pessoal) ou a base aprovada (catálogo). */
  /**
   * Só assunto do catálogo publicado divide conteúdo entre contas (BR-STUDY-013), e com nome e
   * disciplina lidos do banco: o navegador não escolhe a chave nem o texto que vai para a IA.
   * Assunto pessoal ou desconhecido fica só na conta.
   */
  private async catalogTopic(account: AuthAccount, topicId: string) {
    const [subjectId, id, extra] = topicId.split(':');
    if (
      !this.shared ||
      extra !== undefined ||
      !isUuid(subjectId) ||
      !isUuid(id)
    )
      return null;
    const found = await this.shared.catalogTopic(
      account.id,
      account.role,
      subjectId,
      id,
    );
    return found ? { ...found, key: topicKey(topicId, found.topic) } : null;
  }

  private async material(
    account: AuthAccount,
    sessionId: string,
    input: { topic: SessionTopicRef; personalId: string | null },
  ): Promise<{
    title: string;
    discipline: string;
    material: MaterialExcerpt[];
  }> {
    if (input.personalId) {
      const context = await this.personal.context(
        account,
        sessionId,
        input.personalId,
        'questionário e aula de estudo',
      );
      if (!context) throw new NotFoundException('Assunto não encontrado.');
      return {
        title: context.title,
        discipline: 'Assunto pessoal',
        material: context.excerpts,
      };
    }
    let excerpts: MaterialExcerpt[] = [];
    try {
      excerpts = this.knowledge
        ? (
            await this.knowledge.searchApproved(
              `${input.topic.discipline} ${input.topic.topic}`,
              4,
            )
          ).map(({ title, body }) => ({ title, body }))
        : [];
    } catch (error) {
      this.logger.warn(
        `base aprovada indisponível: ${error instanceof Error ? error.message : 'erro'}`,
      );
    }
    return {
      title: input.topic.topic,
      discipline: input.topic.discipline,
      material: excerpts,
    };
  }

  /** Reserva de cota antes, devolução em falha (AGENTS §5); só o questionário gasta coração. */
  private async generate<
    T extends Generated | (Omit<Generated, 'content'> & { content?: string }),
  >(
    account: AuthAccount,
    operation: Operation,
    spendsHeart: boolean,
    run: () => Promise<T>,
  ): Promise<T & { quota: Awaited<ReturnType<AiUsageService['record']>> }> {
    const reservation = await this.usage.reserve(account, operation);
    let heartSpent = false;
    const startedAt = Date.now();
    try {
      if (spendsHeart) {
        await this.hearts.spend(account);
        heartSpent = true;
      }
      const generated = await run();
      const quota = await this.usage.record(account, reservation, {
        model: generated.model,
        operation,
        promptTokens: generated.promptTokens,
        completionTokens: generated.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
      return { ...generated, quota };
    } catch (error) {
      await this.usage.release(account, reservation);
      if (heartSpent) await this.hearts.refund(account);
      if (error instanceof HeartsEmptyException) throw error;
      this.logger.warn(
        `geração do estudo guiado falhou: ${error instanceof Error ? error.message : 'erro'}`,
      );
      // 503, não 502: o Cloudflare troca o corpo de 502/504 da origem pela página dele e o aluno perderia a mensagem.
      throw new ServiceUnavailableException(
        'Não foi possível gerar o conteúdo agora. Tente de novo.',
      );
    }
  }
}
