import { HttpException } from '@nestjs/common';
import { lastValueFrom, of, Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  OneAiCallAtATimeInterceptor,
  WaitForAiCallInterceptor,
} from './one-ai-call-at-a-time.interceptor.js';

const context = (id: string) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ authAccount: { id } }) }),
  }) as never;

describe('OneAiCallAtATimeInterceptor', () => {
  it('recusa a segunda chamada da mesma conta enquanto a primeira não termina', async () => {
    const interceptor = new OneAiCallAtATimeInterceptor();
    const pending = new Subject<string>();
    const first = lastValueFrom(
      interceptor.intercept(context('a'), { handle: () => pending }) as never,
    );

    expect(() =>
      interceptor.intercept(context('a'), { handle: () => of('x') }),
    ).toThrow(HttpException);
    // Outra conta não é afetada.
    await expect(
      lastValueFrom(
        interceptor.intercept(context('b'), {
          handle: () => of('ok'),
        }) as never,
      ),
    ).resolves.toBe('ok');

    pending.next('done');
    pending.complete();
    await first;
    // Terminou: a conta pode chamar de novo.
    await expect(
      lastValueFrom(
        interceptor.intercept(context('a'), {
          handle: () => of('again'),
        }) as never,
      ),
    ).resolves.toBe('again');
  });

  it('libera a conta quando a chamada falha', async () => {
    const interceptor = new OneAiCallAtATimeInterceptor();
    const failing = new Subject<string>();
    const run = lastValueFrom(
      interceptor.intercept(context('a'), { handle: () => failing }) as never,
    ).catch(() => 'failed');
    failing.error(new Error('boom'));
    await run;
    expect(() =>
      interceptor.intercept(context('a'), { handle: () => of('x') }),
    ).not.toThrow();
  });
});

// REG-STUDY-003: F5 durante a geração da aula/questionário fazia o novo pedido levar 429 em loop.
describe('WaitForAiCallInterceptor', () => {
  it('espera a chamada anterior da conta terminar e então roda, uma de cada vez', async () => {
    const interceptor = new WaitForAiCallInterceptor();
    const order: string[] = [];
    const pending = new Subject<string>();
    const first = lastValueFrom(
      interceptor.intercept(context('w'), { handle: () => pending }) as never,
    );
    const waiter = (name: string) =>
      lastValueFrom(
        interceptor.intercept(context('w'), {
          handle: () => {
            order.push(name);
            return of(name);
          },
        }) as never,
      );
    const second = waiter('second');
    const third = waiter('third');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual([]);

    pending.next('first');
    pending.complete();
    await expect(first).resolves.toBe('first');
    await expect(second).resolves.toBe('second');
    await expect(third).resolves.toBe('third');
    expect(order).toEqual(['second', 'third']);
  });

  it('depois do teto de espera responde 429 como antes', async () => {
    class Short extends WaitForAiCallInterceptor {
      protected override readonly waitMs = 20;
    }
    const interceptor = new Short();
    const pending = new Subject<string>();
    const first = lastValueFrom(
      interceptor.intercept(context('t'), { handle: () => pending }) as never,
    );
    await expect(
      lastValueFrom(
        interceptor.intercept(context('t'), { handle: () => of('x') }) as never,
      ),
    ).rejects.toBeInstanceOf(HttpException);
    pending.next('done');
    pending.complete();
    await first;
  });
});
