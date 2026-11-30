import { Logger } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { StudyPlanRepository } from '../../core/ports/study-plan-repository.js';
import type { ProgressSummary } from '../../core/study/progress-summary.js';
import type { LearningPath } from '../../core/study/learning-path.js';
import {
  clockBlock,
  pageBlock,
  pathBlock,
  progressBlock,
  snapshotFromPlan,
  studentBlock,
  topicBlock,
  type ContextBlock,
} from '../../core/tutor/prompt-context.js';

/** O que o serviço precisa do aprendizado (implementado por StudentLearningService). */
export interface TutorLearningSource {
  summary(
    account: AuthAccount,
    input: { now: string; timezoneOffsetMinutes: number; days?: number },
  ): Promise<ProgressSummary>;
  path(account: AuthAccount, now: string): Promise<LearningPath>;
}

/** Horário de Brasília (UTC-3, sem horário de verão), na convenção de getTimezoneOffset. */
const BRASILIA_OFFSET_MINUTES = 180;

/**
 * Monta os blocos de contexto do tutor a partir de dados do servidor (BR-AI-014, ADR 011).
 * Cada fonte é independente: a que falhar fica de fora e a resposta segue.
 */
export class TutorContextService {
  private readonly logger = new Logger(TutorContextService.name);

  constructor(
    private readonly plans: Pick<StudyPlanRepository, 'find'> | null,
    private readonly learning: TutorLearningSource | null,
  ) {}

  async blocks(
    account: AuthAccount,
    options: { page?: string; topicId?: string; now?: Date } = {},
  ): Promise<ContextBlock[]> {
    const now = (options.now ?? new Date()).toISOString();
    const [stored, summary, path] = await Promise.all([
      this.safe(
        'plano',
        async () => (await this.plans?.find(account))?.plan ?? null,
      ),
      this.safe('progresso', async () =>
        this.learning
          ? this.learning.summary(account, {
              now,
              timezoneOffsetMinutes: BRASILIA_OFFSET_MINUTES,
              days: 28,
            })
          : null,
      ),
      this.safe('trilha', async () =>
        this.learning ? this.learning.path(account, now) : null,
      ),
    ]);
    return [
      studentBlock(snapshotFromPlan(stored, account)),
      topicBlock(path, options.topicId),
      progressBlock(summary),
      pathBlock(path),
      pageBlock(options.page),
      clockBlock(now),
    ].filter((block): block is ContextBlock => block !== null);
  }

  private async safe<T>(
    source: string,
    read: () => Promise<T | null>,
  ): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      // Conta sem objetivo ou banco fora: o tutor responde com o que houver.
      this.logger.warn(
        `contexto do tutor sem ${source}: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      return null;
    }
  }
}
