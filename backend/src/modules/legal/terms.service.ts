import {
  BadRequestException,
  ConflictException,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validateTermsInput } from '../../core/legal/terms.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  TermsMailer,
  TermsRepository,
} from '../../core/ports/terms-repository.js';

const ROUND_INTERVAL_MS = 60_000;
const BATCH = 100;

/**
 * Termos de Uso versionados (BR-TERMS-001). Publicar cria a versão e dispara o aviso: dentro do
 * app (quem não aceitou a vigente vê o aviso) e por e-mail. O e-mail sai em rodadas que leem o
 * estado do banco (`terms_notices`): reiniciar não perde nem repete envio.
 * shortcut: a rodada manda em série, 100 por minuto; com dezenas de milhares de contas, paralelizar
 * ou mover para a fila do worker.
 */
export class TermsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(TermsService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly repository: TermsRepository | null,
    private readonly mailer: TermsMailer | null,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.repository || !this.mailer) return;
    // Uma rodada na partida (retoma o que ficou pendente); ela mesma agenda a próxima enquanto houver.
    void this.notifyRound();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async current() {
    return { current: (await this.repository?.current()) ?? null };
  }

  async accept(
    account: AuthAccount,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const repository = this.required();
    const current = await repository.current();
    if (!current) throw new ConflictException('Não há termos publicados.');
    await repository.accept(account.id, account.role, current.version, meta);
    return { ok: true as const, version: current.version };
  }

  async adminView(account: AuthAccount) {
    const repository = this.required();
    return {
      current: await repository.current(),
      history: await repository.history(account.id, 20),
      emailConfigured: this.mailer !== null,
    };
  }

  async publish(account: AuthAccount, body: unknown) {
    const repository = this.required();
    let input;
    try {
      input = validateTermsInput(body);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const current = await repository.current();
    if (current && current.body === input.body)
      throw new BadRequestException(
        'O texto não mudou desde a versão vigente.',
      );
    const published = await repository.publish(account.id, input);
    // Já começa o envio; a própria rodada agenda a seguinte até acabarem os destinatários.
    void this.notifyRound();
    return {
      version: published.version,
      emailConfigured: this.mailer !== null,
    };
  }

  /** Retorna quantos e-mails saíram nesta rodada. */
  async notifyRound(): Promise<number> {
    if (!this.repository || !this.mailer || this.running) return 0;
    this.running = true;
    let sent = 0;
    let more = false;
    try {
      const current = await this.repository.current();
      if (!current) return 0;
      const recipients = await this.repository.pendingNotices(
        current.version,
        BATCH,
      );
      more = recipients.length > 0;
      for (const person of recipients) {
        let ok = false;
        try {
          await this.mailer.sendTermsUpdated({
            email: person.email,
            name: person.name,
            summary: current.summary,
            version: current.version,
          });
          ok = true;
          sent += 1;
        } catch (error) {
          this.logger.warn(
            `aviso de termos falhou para ${person.userId}: ${error instanceof Error ? error.message : 'erro'}`,
          );
        }
        await this.repository.recordNotice(current.version, person.userId, ok);
      }
    } catch (error) {
      this.logger.error(
        `rodada de aviso dos termos falhou: ${error instanceof Error ? error.message : 'erro'}`,
      );
    } finally {
      this.running = false;
    }
    if (more) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.notifyRound(), ROUND_INTERVAL_MS);
      this.timer.unref();
    }
    if (sent) this.logger.log(`avisos de termos enviados: ${sent}`);
    return sent;
  }

  private required(): TermsRepository {
    if (!this.repository)
      throw new ServiceUnavailableException(
        'Os termos exigem o banco de dados.',
      );
    return this.repository;
  }
}
