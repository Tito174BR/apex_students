import {
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { AuthRepository } from '../../core/ports/auth-repository.js';

const RETENTION_DAYS = 7;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1_000;

/** Mantém a tabela de sessões limitada sem depender de cron externo. */
export class AuthSessionMaintenance
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(AuthSessionMaintenance.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly repository: AuthRepository | null) {}

  onApplicationBootstrap(): void {
    void this.cleanup();
    this.timer = setInterval(() => void this.cleanup(), CLEANUP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async cleanup(): Promise<number> {
    if (!this.repository) return 0;
    try {
      const removed =
        await this.repository.purgeExpiredSessions(RETENTION_DAYS);
      if (removed > 0)
        this.logger.log(`removed ${removed} stale auth sessions`);
      return removed;
    } catch (error) {
      this.logger.error(
        `auth session cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return 0;
    }
  }
}
