import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  QUESTION_HEARTS_REPOSITORY,
  type QuestionHeartsRepository,
} from '../../core/ports/question-hearts-repository.js';
import {
  heartsStatus,
  type HeartsStatus,
} from '../../core/subscription/question-hearts.js';

export class HeartsEmptyException extends HttpException {
  constructor(readonly hearts: HeartsStatus) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'AI_HEARTS_EMPTY',
        message:
          'Seus corações de questões acabaram. Um volta com o tempo; planos melhores recuperam mais rápido.',
        hearts,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** Corações das questões geradas por IA (BR-AI-008); a regra mora em `core/subscription/question-hearts`. */
@Injectable()
export class QuestionHeartsService {
  private readonly logger = new Logger(QuestionHeartsService.name);

  constructor(
    @Inject(QUESTION_HEARTS_REPOSITORY)
    private readonly repository: QuestionHeartsRepository | null,
  ) {}

  /** Sem banco não há saldo para guardar: a contagem fica desligada (dev sem DATABASE_URL). */
  async status(account: AuthAccount): Promise<HeartsStatus> {
    const now = new Date();
    return this.repository
      ? this.repository.status(account.id, account.role, account.plan, now)
      : heartsStatus(account.plan, null, now);
  }

  /** Gasta um coração antes de gerar; lança quando não há nenhum. */
  async spend(account: AuthAccount): Promise<HeartsStatus> {
    const now = new Date();
    if (!this.repository) return heartsStatus(account.plan, null, now);
    const result = await this.repository.spend(
      account.id,
      account.role,
      account.plan,
      now,
    );
    if (!result.ok) throw new HeartsEmptyException(result.status);
    return result.status;
  }

  /** A geração falhou: o estudante não recebeu questões, então o coração volta. */
  async refund(account: AuthAccount): Promise<HeartsStatus | null> {
    if (!this.repository) return null;
    try {
      return await this.repository.refund(
        account.id,
        account.role,
        account.plan,
        new Date(),
      );
    } catch (error) {
      this.logger.error(
        `falha ao devolver coração: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      return null;
    }
  }
}
