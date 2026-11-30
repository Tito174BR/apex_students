import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';
import { PAYMENTS_WEBHOOK_TOKEN } from '../../platform/config/payments-config.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { BillingService } from './billing.service.js';

@Controller('plans')
export class PublicPlansController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  async list() {
    return { items: await this.billing.publicPlans() };
  }
}

@Controller('users/me/plan')
@UseGuards(AuthGuard)
export class CurrentPlanController {
  @Get()
  current(@CurrentAccount() account: AuthAccount) {
    return PLAN_CATALOG[account.plan];
  }
}

@Controller('users/me/subscription')
@UseGuards(AuthGuard)
export class SubscriptionController {
  constructor(private readonly billing: BillingService) {}

  /** Estado atual; reconcilia com o serviço de pagamentos e atualiza o plano da conta. */
  @Get()
  status(@CurrentAccount() account: AuthAccount) {
    return this.billing.status(account);
  }

  /** `{ plan, method, cpfCnpj, ...faturamento, encryptedCard }` — nunca preço. */
  @Post()
  subscribe(
    @CurrentAccount() account: AuthAccount,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.billing.subscribe(account, body, request.ip);
  }

  /** Chave pública para cifrar o cartão no navegador; só a Aurora Payments abre. */
  @Get('card-key')
  cardKey() {
    return this.billing.cardEncryptionKey();
  }

  @Get('pix')
  pix(@CurrentAccount() account: AuthAccount) {
    return this.billing.pix(account);
  }

  @Get('payments')
  async payments(@CurrentAccount() account: AuthAccount) {
    return { items: await this.billing.payments(account) };
  }

  @Post('cancel')
  @HttpCode(200)
  cancel(@CurrentAccount() account: AuthAccount) {
    return this.billing.cancel(account);
  }
}

@Controller('internal/billing')
export class BillingEventsController {
  constructor(
    private readonly billing: BillingService,
    @Inject(PAYMENTS_WEBHOOK_TOKEN)
    private readonly webhookToken: string | null,
  ) {}

  @Post('events')
  event(
    @Headers('x-payments-webhook-token') supplied: string | undefined,
    @Body() body: unknown,
  ) {
    if (
      !supplied ||
      !this.webhookToken ||
      !sameSecret(supplied, this.webhookToken)
    ) {
      throw new UnauthorizedException('Evento de pagamento não autorizado.');
    }
    return this.billing.receiveGatewayEvent(body);
  }
}

function sameSecret(actual: string, expected: string): boolean {
  const left = createHash('sha256').update(actual).digest();
  const right = createHash('sha256').update(expected).digest();
  return timingSafeEqual(left, right);
}
