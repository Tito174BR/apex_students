import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validateReason } from '../../core/admin/admin-policy.js';
import {
  ADMIN_REPOSITORY,
  type AdminRepository,
} from '../../core/ports/admin-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  PAYMENTS_OPERATIONS,
  PaymentsProviderError,
  type PaymentsIntegrationSettings,
  type PaymentsOperations,
} from '../../core/ports/payments-gateway.js';

type Body = Record<string, unknown>;

const SETTINGS_FIELDS = [
  'checkoutSuccessUrl',
  'checkoutCancelUrl',
  'checkoutExpiredUrl',
  'webhookUrl',
  'webhookEmail',
] as const;
const WEBHOOK_STATES = ['PENDING', 'PROCESSING', 'PROCESSED', 'FAILED', 'DEAD'];

/**
 * Preços, integração com a Asaas e fila de webhooks da Aurora Payments, operados pelo
 * painel (BR-ADMIN-011). As regras (versão do preço, HTTPS, caminho do webhook) são da
 * Aurora; aqui ficam o motivo e a auditoria, gravada só depois de dar certo.
 */
@Injectable()
export class AdminPaymentsService {
  private readonly logger = new Logger(AdminPaymentsService.name);

  constructor(
    @Inject(ADMIN_REPOSITORY)
    private readonly repository: AdminRepository | null,
    @Inject(PAYMENTS_OPERATIONS)
    private readonly payments: PaymentsOperations | null,
  ) {}

  async prices() {
    return { prices: await this.call((p) => p.listPriceVersions()) };
  }

  async createPrice(admin: AuthAccount, body: Body) {
    const reason = reasonOf(body);
    const plan = body.plan;
    if (plan !== 'PRO' && plan !== 'APEX') {
      throw new BadRequestException('Plano deve ser PRO ou APEX.');
    }
    const version = Number(body.version);
    const amountCents = Number(body.amountCents);
    if (!Number.isSafeInteger(version) || !Number.isSafeInteger(amountCents)) {
      throw new BadRequestException('Versão e valor devem ser inteiros.');
    }
    await this.call((p) =>
      p.createPriceVersion({ plan, version, amountCents }),
    );
    await this.audit(
      admin,
      'PAYMENTS_PRICE_CREATE',
      `${plan}:v${version}`,
      reason,
    );
    return this.prices();
  }

  async integration() {
    return this.call((p) => p.integration());
  }

  async saveIntegration(admin: AuthAccount, body: Body) {
    const reason = reasonOf(body);
    const settings = {} as PaymentsIntegrationSettings;
    for (const field of SETTINGS_FIELDS) {
      const value = body[field];
      if (typeof value !== 'string' || !value.trim()) {
        throw new BadRequestException(`Preencha ${field}.`);
      }
      settings[field] = value.trim();
    }
    await this.call((p) => p.saveIntegration(settings));
    await this.audit(admin, 'PAYMENTS_SETTINGS_SAVE', 'integration', reason);
    return this.integration();
  }

  async syncWebhook(admin: AuthAccount, body: Body) {
    const reason = reasonOf(body);
    const id = await this.call((p) => p.syncAsaasWebhook());
    await this.audit(admin, 'PAYMENTS_WEBHOOK_SYNC', id || 'asaas', reason);
    return this.integration();
  }

  async webhooks(state: unknown) {
    const filter = typeof state === 'string' && state ? state : null;
    if (filter && !WEBHOOK_STATES.includes(filter)) {
      throw new BadRequestException('Estado de webhook inválido.');
    }
    return { events: await this.call((p) => p.listWebhookEvents(filter)) };
  }

  async retryWebhook(admin: AuthAccount, id: string, body: Body) {
    const reason = reasonOf(body);
    if (!id || id.length > 180)
      throw new BadRequestException('Evento inválido.');
    await this.call((p) => p.retryWebhookEvent(id));
    await this.audit(admin, 'PAYMENTS_WEBHOOK_RETRY', id, reason);
    return { id, state: 'PENDING' };
  }

  private async call<T>(fn: (p: PaymentsOperations) => Promise<T>): Promise<T> {
    if (!this.payments) {
      throw new ServiceUnavailableException({
        code: 'PAYMENTS_NOT_CONFIGURED',
        message:
          'Pagamentos não configurados na API: faltam PAYMENTS_API_URL e PAYMENTS_INTERNAL_API_KEY.',
      });
    }
    try {
      return await fn(this.payments);
    } catch (error) {
      if (!(error instanceof PaymentsProviderError)) throw error;
      this.logger.warn(`payments ops error: ${error.code} (${error.status})`);
      throw toHttpError(error);
    }
  }

  private async audit(
    admin: AuthAccount,
    action: string,
    targetId: string,
    reason: string,
  ): Promise<void> {
    if (!this.repository) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    await this.repository.recordPaymentsAction(
      admin.id,
      action,
      targetId,
      reason,
    );
  }
}

function reasonOf(body: Body): string {
  try {
    return validateReason(body.reason);
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

/** Uma mensagem por causa: o admin precisa saber se é rede, demora, chave, Asaas ou a Aurora. */
function toHttpError(error: PaymentsProviderError): Error {
  const body = (code: string, message: string) => ({ code, message });
  if (error.code === 'PAYMENTS_TIMEOUT') {
    return new ServiceUnavailableException(
      body(
        error.code,
        'A Aurora Payments demorou demais para responder. Tente de novo em instantes.',
      ),
    );
  }
  if (error.status === 0) {
    return new ServiceUnavailableException(
      body(
        'PAYMENTS_UNREACHABLE',
        'A API não conseguiu conectar na Aurora Payments: confira se o container dela está de pé e na mesma rede da API.',
      ),
    );
  }
  if (error.status === 401 || error.status === 403) {
    return new ServiceUnavailableException(
      body(
        'PAYMENTS_AUTH',
        'A Aurora Payments recusou a chave interna do APEX: PAYMENTS_INTERNAL_API_KEY não é a mesma nos dois lados.',
      ),
    );
  }
  // 502 da Aurora é recusa da Asaas (ex.: webhook não confirmado) e já vem com mensagem útil.
  if (error.status === 502) {
    return new ServiceUnavailableException(body(error.code, error.message));
  }
  if (error.status >= 500) {
    return new ServiceUnavailableException(
      body(
        error.code,
        `A Aurora Payments teve um erro interno (${error.code}). Veja os logs do container dela.`,
      ),
    );
  }
  if (error.status === 404) {
    return new NotFoundException(body(error.code, error.message));
  }
  if (error.status === 409) {
    return new ConflictException(body(error.code, error.message));
  }
  return new BadRequestException(body(error.code, error.message));
}
