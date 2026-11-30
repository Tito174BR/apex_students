import {
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type {
  BillingRepository,
  PaymentReminderCandidate,
  PaymentReminderMailer,
} from '../../core/ports/billing-repository.js';
import {
  isPaymentPending,
  paymentReminderDue,
} from '../../core/subscription/payment-reminder.js';
import { PLAN_CATALOG } from '../../core/subscription/plan-catalog.js';
import type { BillingService } from './billing.service.js';

const RUN_INTERVAL_MS = 6 * 60 * 60 * 1_000;
const BATCH = 200;

/**
 * Avisa por e-mail quem tem cobrança pendente (BR-SUBSCRIPTION-010). O estado
 * fica no banco; o timer só dispara a rodada, então reiniciar não perde nem
 * repete aviso.
 */
export class PaymentReminderService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PaymentReminderService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly repository: BillingRepository | null,
    private readonly billing: BillingService,
    private readonly mailer: PaymentReminderMailer | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  onApplicationBootstrap(): void {
    if (!this.repository || !this.mailer) return;
    void this.run();
    this.timer = setInterval(() => void this.run(), RUN_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Retorna quantos lembretes saíram nesta rodada. */
  async run(): Promise<number> {
    if (!this.repository || !this.mailer || this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const now = this.clock();
      const candidates =
        await this.repository.listPaymentReminderCandidates(BATCH);
      for (const candidate of candidates) {
        if (!paymentReminderDue(candidate, now)) continue;
        try {
          if (await this.remind(candidate)) sent++;
        } catch (error) {
          this.logger.warn(
            `payment reminder for subscription ${candidate.subscriptionId} failed: ${describe(error)}`,
          );
        }
      }
    } catch (error) {
      this.logger.error(`payment reminder round failed: ${describe(error)}`);
    } finally {
      this.running = false;
    }
    if (sent) this.logger.log(`sent ${sent} payment reminders`);
    return sent;
  }

  private async remind(candidate: PaymentReminderCandidate): Promise<boolean> {
    // Webhook perdido não pode virar cobrança indevida: confirma com a Aurora antes de avisar.
    const current = await this.billing.status(candidate.account);
    if (
      current.syncFailed ||
      current.subscription?.id !== candidate.subscriptionId ||
      !isPaymentPending(current.subscription.status)
    )
      return false;
    const repository = this.repository!;
    const claimed = await repository.claimPaymentReminder(
      candidate.subscriptionId,
      candidate.lastReminderAt,
    );
    if (!claimed) return false;
    try {
      await this.mailer!.sendPaymentReminder({
        email: candidate.email,
        name: candidate.name,
        planName: PLAN_CATALOG[candidate.plan].name,
        method: candidate.method,
      });
    } catch (error) {
      await repository.releasePaymentReminder(
        candidate.subscriptionId,
        candidate.lastReminderAt,
      );
      throw error;
    }
    return true;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
