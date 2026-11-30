import { OneAiCallAtATimeInterceptor } from '../../platform/http/one-ai-call-at-a-time.interceptor.js';
import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { EmailVerifiedGuard } from '../auth/email-verified.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { CurrentSessionId } from '../auth/current-session-id.decorator.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';
import {
  PERSONAL_PREFIX,
  PersonalStudyMaterialService,
} from './personal-study-material.service.js';
import { StudyTimeService } from './study-time.service.js';
import { AiUsageService } from '../ai/ai-usage.service.js';
import {
  HeartsEmptyException,
  QuestionHeartsService,
} from '../ai/question-hearts.service.js';
import {
  buildSessionPlan,
  type SessionTopicRef,
} from '../../core/study/session-plan.js';
import {
  isEntryPoint,
  placeDiagnostic,
  type ConceptRef,
  type DiagnosticInput,
} from '../../core/study/diagnostic-placement.js';
import {
  applySessionOutcome,
  isConfidence,
  type TopicProgress,
} from '../../core/study/topic-progress.js';
import {
  buildLearningPath,
  type PathTopicInput,
} from '../../core/study/learning-path.js';
import {
  summarizeProgress,
  type SessionRecord,
} from '../../core/study/progress-summary.js';
import {
  ASSIST_KINDS,
  LearningAssistService,
  type AssistKind,
} from './learning-assist.service.js';
import { DiagnosticQuestionService } from './diagnostic-question.service.js';

interface SessionPlanBody {
  topic?: unknown;
  completedSessions?: unknown;
  dueReviews?: unknown;
  interleaveWith?: unknown;
  entry?: unknown;
  focusConcepts?: unknown;
}

interface SessionOutcomeBody {
  previous?: unknown;
  outcome?: {
    topicId?: unknown;
    completedAt?: unknown;
    correct?: unknown;
    total?: unknown;
    guessed?: unknown;
    confidence?: unknown;
  };
}

interface PathBody {
  topics?: unknown;
  progress?: unknown;
  inProgressTopicIds?: unknown;
  now?: unknown;
}

interface ProgressSummaryBody {
  history?: unknown;
  progress?: unknown;
  now?: unknown;
  timezoneOffsetMinutes?: unknown;
  days?: unknown;
}

const MAX_ITEMS = 500;
const MAX_DIAGNOSTIC_CONCEPTS = 50;
const MAX_FOCUS_CONCEPTS = 20;

interface AssistBody {
  kind?: unknown;
  topic?: unknown;
  discipline?: unknown;
  /** `personal:<uuid>`: assunto pessoal; título e material vêm do banco (BR-PERSONAL-007). */
  topicId?: unknown;
}

interface DiagnosticQuestionsBody {
  topic?: unknown;
  concepts?: unknown;
}

// Sem persistência ainda: o frontend guarda o progresso e o devolve a cada
// chamada (ver docs/BACKEND_PENDENCIAS.md, seção 3).
@Controller('learning')
export class LearningController {
  private readonly logger = new Logger(LearningController.name);

  constructor(
    private readonly assistService: LearningAssistService,
    private readonly diagnosticQuestionService: DiagnosticQuestionService,
    private readonly aiUsage: AiUsageService,
    private readonly hearts: QuestionHeartsService,
    private readonly personalMaterial: PersonalStudyMaterialService,
    private readonly studyTime: StudyTimeService,
  ) {}

  @Post('session-plan')
  @HttpCode(200)
  sessionPlan(@Body() body: SessionPlanBody) {
    if (!isTopicRef(body.topic)) {
      throw new BadRequestException('topic must have id, topic and discipline');
    }
    const interleaveWith = body.interleaveWith ?? [];
    if (!Array.isArray(interleaveWith) || !interleaveWith.every(isTopicRef)) {
      throw new BadRequestException('interleaveWith must be a list of topics');
    }
    if (body.entry !== undefined && !isEntryPoint(body.entry)) {
      throw new BadRequestException('invalid diagnostic entry');
    }
    if (
      body.focusConcepts !== undefined &&
      (!isList(body.focusConcepts, isShortText) ||
        body.focusConcepts.length > MAX_FOCUS_CONCEPTS)
    ) {
      throw new BadRequestException('focusConcepts must be a list of names');
    }

    try {
      return buildSessionPlan({
        topic: body.topic,
        completedSessions: Number(body.completedSessions ?? 0),
        dueReviews: Number(body.dueReviews ?? 0),
        interleaveWith,
        ...(isEntryPoint(body.entry) ? { entry: body.entry } : {}),
        ...(Array.isArray(body.focusConcepts)
          ? { focusConcepts: body.focusConcepts as string[] }
          : {}),
      });
    } catch (error) {
      throw new BadRequestException(messageOf(error));
    }
  }

  @Post('session-outcome')
  @HttpCode(200)
  sessionOutcome(@Body() body: SessionOutcomeBody) {
    const outcome = body.outcome;
    if (
      !outcome ||
      typeof outcome.topicId !== 'string' ||
      typeof outcome.completedAt !== 'string' ||
      typeof outcome.correct !== 'number' ||
      typeof outcome.total !== 'number' ||
      (outcome.guessed !== undefined && typeof outcome.guessed !== 'number') ||
      !isConfidence(outcome.confidence)
    ) {
      throw new BadRequestException('invalid session outcome');
    }
    if (body.previous != null && !isProgress(body.previous)) {
      throw new BadRequestException('invalid previous progress');
    }

    try {
      return applySessionOutcome(body.previous ?? null, {
        topicId: outcome.topicId,
        completedAt: outcome.completedAt,
        correct: outcome.correct,
        total: outcome.total,
        ...(typeof outcome.guessed === 'number'
          ? { guessed: outcome.guessed }
          : {}),
        confidence: outcome.confidence,
      });
    } catch (error) {
      throw new BadRequestException(messageOf(error));
    }
  }

  @Post('diagnostic/questions')
  @UseInterceptors(OneAiCallAtATimeInterceptor)
  @HttpCode(200)
  @UseGuards(AuthGuard, EmailVerifiedGuard)
  async diagnosticQuestions(
    @CurrentAccount() account: AuthAccount,
    @Body() body: DiagnosticQuestionsBody,
  ) {
    if (!isTopicRef(body.topic)) {
      throw new BadRequestException('topic must have id, topic and discipline');
    }
    await this.studyTime.assertCanStudy(account);
    if (body.concepts !== undefined && !isList(body.concepts, isConceptRef)) {
      throw new BadRequestException(
        'concepts must be a list of catalog concepts',
      );
    }
    if (
      Array.isArray(body.concepts) &&
      body.concepts.length > MAX_DIAGNOSTIC_CONCEPTS
    ) {
      throw new BadRequestException('at most 50 concepts are allowed');
    }

    const reservation = await this.aiUsage.reserve(
      account,
      'learning.diagnostic',
    );
    let heartSpent = false;
    const startedAt = Date.now();
    try {
      await this.hearts.spend(account);
      heartSpent = true;
      const { questions, model, usage } =
        await this.diagnosticQuestionService.generate({
          topic: body.topic,
          ...(Array.isArray(body.concepts)
            ? { concepts: body.concepts as ConceptRef[] }
            : {}),
        });
      const quota = await this.aiUsage.record(account, reservation, {
        model,
        operation: 'learning.diagnostic',
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
      return { questions, quota, hearts: await this.hearts.status(account) };
    } catch (error) {
      await this.aiUsage.release(account, reservation);
      if (heartSpent) await this.hearts.refund(account);
      if (error instanceof HeartsEmptyException) throw error;
      this.logFailure('diagnóstico', error);
      throw new BadGatewayException(
        'Não foi possível gerar questões diagnósticas válidas',
      );
    }
  }

  @Post('diagnostic/placement')
  @HttpCode(200)
  diagnosticPlacement(@Body() body: unknown) {
    try {
      return placeDiagnostic(body as DiagnosticInput);
    } catch (error) {
      throw new BadRequestException(messageOf(error));
    }
  }

  @Post('path')
  @HttpCode(200)
  path(@Body() body: PathBody) {
    if (!isList(body.topics, isPathTopic)) {
      throw new BadRequestException('topics must be a list of plan topics');
    }
    if (!isList(body.progress ?? [], isProgress)) {
      throw new BadRequestException('invalid progress list');
    }
    if (!isList(body.inProgressTopicIds ?? [], isShortText)) {
      throw new BadRequestException('inProgressTopicIds must be a list of ids');
    }
    if (typeof body.now !== 'string') {
      throw new BadRequestException('now is required');
    }

    try {
      return buildLearningPath({
        topics: body.topics,
        progress: (body.progress ?? []) as TopicProgress[],
        inProgressTopicIds: (body.inProgressTopicIds ?? []) as string[],
        now: body.now,
      });
    } catch (error) {
      throw new BadRequestException(messageOf(error));
    }
  }

  @Post('progress-summary')
  @HttpCode(200)
  progressSummary(@Body() body: ProgressSummaryBody) {
    if (!isList(body.history ?? [], isSessionRecord)) {
      throw new BadRequestException('invalid session history');
    }
    if (!isList(body.progress ?? [], isProgressWithDiscipline)) {
      throw new BadRequestException('invalid progress list');
    }
    if (
      typeof body.now !== 'string' ||
      typeof body.timezoneOffsetMinutes !== 'number' ||
      (body.days !== undefined && typeof body.days !== 'number')
    ) {
      throw new BadRequestException(
        'now and timezoneOffsetMinutes are required',
      );
    }

    try {
      return summarizeProgress({
        history: (body.history ?? []) as SessionRecord[],
        progress: (body.progress ?? []) as (TopicProgress & {
          disciplineId: string;
          discipline: string;
        })[],
        now: body.now,
        timezoneOffsetMinutes: body.timezoneOffsetMinutes,
        ...(body.days !== undefined ? { days: body.days } : {}),
      });
    } catch (error) {
      throw new BadRequestException(messageOf(error));
    }
  }

  @Post('assist')
  @UseInterceptors(OneAiCallAtATimeInterceptor)
  @HttpCode(200)
  @UseGuards(AuthGuard, EmailVerifiedGuard)
  async assist(
    @CurrentAccount() account: AuthAccount,
    @CurrentSessionId() sessionId: string,
    @Body() body: AssistBody,
  ) {
    if (!(ASSIST_KINDS as readonly unknown[]).includes(body.kind)) {
      throw new BadRequestException('invalid assist kind');
    }
    if (!isShortText(body.topic) || !isShortText(body.discipline)) {
      throw new BadRequestException('topic and discipline are required');
    }
    // BR-STUDY-011: tempo de estudo esgotado não gera conteúdo do passo a passo.
    await this.studyTime.assertCanStudy(account);
    const personalId = personalTopicId(body.topicId);
    // Antes de reservar cota: assunto que não é da conta não gasta nada.
    const personal = personalId
      ? await this.personalMaterial.context(
          account,
          sessionId,
          personalId,
          String(body.kind),
        )
      : null;
    if (personalId && !personal)
      throw new NotFoundException('Assunto não encontrado.');

    const reservation = await this.aiUsage.reserve(account, 'learning.assist');
    // Só a geração de questões gasta coração; teoria e exemplos não.
    const spendsHeart = body.kind === 'QUESTIONS';
    let heartSpent = false;
    const startedAt = Date.now();
    try {
      if (spendsHeart) {
        await this.hearts.spend(account);
        heartSpent = true;
      }
      const { content, sources, model, usage } =
        await this.assistService.assist({
          kind: body.kind as AssistKind,
          topic: personal?.title ?? body.topic.trim(),
          discipline: personal ? 'Assunto pessoal' : body.discipline.trim(),
          ...(personal?.excerpts.length && personal.source !== 'NONE'
            ? {
                studentMaterial: {
                  source: personal.source,
                  excerpts: personal.excerpts,
                },
              }
            : {}),
        });
      const quota = await this.aiUsage.record(account, reservation, {
        model,
        operation: 'learning.assist',
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        latencyMs: Date.now() - startedAt,
      });
      return {
        content,
        sources,
        quota,
        ...(spendsHeart ? { hearts: await this.hearts.status(account) } : {}),
      };
    } catch (error) {
      await this.aiUsage.release(account, reservation);
      if (heartSpent) await this.hearts.refund(account);
      if (error instanceof HeartsEmptyException) throw error;
      this.logFailure('assistência', error);
      throw new BadGatewayException('AI provider is unavailable');
    }
  }

  // O 502 esconde a causa do aluno, mas o operador precisa dela (provedor, JSON inválido, cota).
  private logFailure(operation: string, error: unknown): void {
    this.logger.warn(
      `${operation} falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
    );
  }
}

/** `personal:<uuid>` → uuid; ausente → null; outro formato → 400. */
function personalTopicId(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string')
    throw new BadRequestException('invalid topicId');
  if (!value.startsWith(PERSONAL_PREFIX)) return null;
  const id = value.slice(PERSONAL_PREFIX.length);
  if (!UUID_PATTERN.test(id)) throw new BadRequestException('invalid topicId');
  return id;
}

function isTopicRef(value: unknown): value is SessionTopicRef {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return isShortText(v.id) && isShortText(v.topic) && isShortText(v.discipline);
}

function isShortText(value: unknown): value is string {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.length <= 200
  );
}

function isConceptRef(value: unknown): value is ConceptRef {
  if (typeof value !== 'object' || value === null) return false;
  const concept = value as Record<string, unknown>;
  return (
    isShortText(concept.name) &&
    (concept.id === undefined || isShortText(concept.id))
  );
}

function isProgress(value: unknown): value is TopicProgress {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.topicId === 'string' &&
    typeof v.status === 'string' &&
    typeof v.mastery === 'number' &&
    v.mastery >= 0 &&
    v.mastery <= 1 &&
    Number.isInteger(v.sessions) &&
    Number.isInteger(v.reviewStage) &&
    (v.lastStudiedAt === null || typeof v.lastStudiedAt === 'string') &&
    (v.nextReviewAt === null || typeof v.nextReviewAt === 'string')
  );
}

function isList<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
): value is T[] {
  return (
    Array.isArray(value) && value.length <= MAX_ITEMS && value.every(guard)
  );
}

function isPathTopic(value: unknown): value is PathTopicInput {
  return (
    isTopicRef(value) &&
    isShortText((value as unknown as Record<string, unknown>).disciplineId)
  );
}

function isProgressWithDiscipline(
  value: unknown,
): value is TopicProgress & { disciplineId: string; discipline: string } {
  if (!isProgress(value)) return false;
  const v = value as unknown as Record<string, unknown>;
  return isShortText(v.disciplineId) && isShortText(v.discipline);
}

function isSessionRecord(value: unknown): value is SessionRecord {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    isShortText(v.topicId) &&
    isShortText(v.disciplineId) &&
    isShortText(v.discipline) &&
    typeof v.completedAt === 'string' &&
    typeof v.minutes === 'number' &&
    typeof v.correct === 'number' &&
    typeof v.total === 'number' &&
    (v.guessed === undefined || typeof v.guessed === 'number')
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'invalid request';
}
