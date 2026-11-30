import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { finalize, from, type Observable, switchMap } from 'rxjs';
import type { AuthenticatedRequest } from '../../modules/auth/auth.guard.js';

/**
 * Uma chamada de IA por conta de cada vez. A cota é lida antes da chamada e gravada
 * depois; sem isto, pedidos em paralelo passam todos pela leitura e estouram o limite.
 * shortcut: o controle vive na memória deste processo; com mais de uma réplica da API,
 * trocar por uma reserva atômica da cota no banco.
 */
// Compartilhado entre módulos: o Nest cria uma instância do interceptor por módulo.
const inFlight = new Map<string, Promise<void>>();

function busy(): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code: 'AI_CALL_IN_PROGRESS',
      message: 'Aguarde a resposta anterior terminar para perguntar de novo.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/** Marca a conta como ocupada; devolve quem libera. */
function lock(accountId: string): () => void {
  let release!: () => void;
  inFlight.set(accountId, new Promise<void>((resolve) => (release = resolve)));
  return () => {
    inFlight.delete(accountId);
    release();
  };
}

@Injectable()
export class OneAiCallAtATimeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const accountId = context.switchToHttp().getRequest<AuthenticatedRequest>()
      .authAccount?.id;
    if (!accountId) return next.handle();
    if (!inFlight.has(accountId)) {
      const release = lock(accountId);
      return next.handle().pipe(finalize(release));
    }
    return this.whenBusy(accountId, next);
  }

  protected whenBusy(
    _accountId: string,
    _next: CallHandler,
  ): Observable<unknown> {
    throw busy();
  }
}

/**
 * Para pedidos que retomam o mesmo trabalho (questionário e aula do estudo guiado, BR-STUDY-013):
 * depois de um F5 a geração anterior continua no servidor e grava o resultado. Em vez de 429,
 * o novo pedido espera ela terminar e roda em seguida, recebendo o que já foi gravado.
 */
@Injectable()
export class WaitForAiCallInterceptor extends OneAiCallAtATimeInterceptor {
  /** Teto da espera: o nginx corta em 420 s. */
  protected readonly waitMs: number = 400_000;

  protected override whenBusy(
    accountId: string,
    next: CallHandler,
  ): Observable<unknown> {
    return from(this.acquire(accountId)).pipe(
      switchMap((release) => next.handle().pipe(finalize(release))),
    );
  }

  /** Espera a conta ficar livre e já a marca, no mesmo passo, para dois à espera não rodarem juntos. */
  private async acquire(accountId: string): Promise<() => void> {
    const deadline = Date.now() + this.waitMs;
    for (
      let current = inFlight.get(accountId);
      current;
      current = inFlight.get(accountId)
    ) {
      const left = deadline - Date.now();
      if (left <= 0) throw busy();
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        current,
        new Promise((resolve) => (timer = setTimeout(resolve, left))),
      ]);
      clearTimeout(timer);
    }
    return lock(accountId);
  }
}
