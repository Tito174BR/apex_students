import { HttpException, HttpStatus } from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { StudyTimeRepository } from '../../core/ports/study-time-repository.js';
import {
  applyHeartbeat,
  studyTimeStatus,
  type StudyTimeStatus,
} from '../../core/study/study-time.js';

export class StudyTimeExceededException extends HttpException {
  constructor(status: StudyTimeStatus) {
    super(
      {
        statusCode: 429,
        code: 'STUDY_TIME_LIMIT',
        message:
          'Você usou todo o tempo de estudo seguido do seu plano. Ele recarrega depois de 3 horas de descanso.',
        studyTime: status,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** BR-STUDY-011: tempo de estudo do passo a passo por plano, com recarga após 3 h sem estudar. */
export class StudyTimeService {
  constructor(
    private readonly repository: StudyTimeRepository | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Sem banco não há como medir: sem limite (dev sem DATABASE_URL). */
  async status(account: AuthAccount): Promise<StudyTimeStatus> {
    const state = this.repository
      ? await this.repository.get(account.id, account.role)
      : null;
    return studyTimeStatus(account.plan, account.role, state, this.clock());
  }

  async heartbeat(
    account: AuthAccount,
    seconds: number,
  ): Promise<StudyTimeStatus> {
    if (!this.repository) return this.status(account);
    const now = this.clock();
    const before = await this.status(account);
    // Já esgotado: não soma mais (a página pausa a sessão ao receber `blocked`).
    if (before.blocked) return before;
    const state = await this.repository.update(
      account.id,
      account.role,
      (current) => applyHeartbeat(current, seconds, now),
    );
    return studyTimeStatus(account.plan, account.role, state, now);
  }

  /** Antes de gerar conteúdo do passo a passo: esgotado vira 429. */
  async assertCanStudy(account: AuthAccount): Promise<StudyTimeStatus> {
    const status = await this.status(account);
    if (status.blocked) throw new StudyTimeExceededException(status);
    return status;
  }
}
