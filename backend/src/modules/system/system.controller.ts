import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Sequelize } from 'sequelize';
import { DATABASE_SEQUELIZE } from '../../platform/database/database.module.js';

@Controller()
export class SystemController {
  constructor(
    @Inject(DATABASE_SEQUELIZE) private readonly sequelize: Sequelize | null,
  ) {}

  /** Vivacidade: o processo responde. Usada pelo healthcheck do contêiner. */
  @Get('health')
  @SkipThrottle()
  health() {
    return { status: 'ok', service: 'app-estudantes-api', apiVersion: 'v1' };
  }

  /**
   * Prontidão: o banco responde. O balanceador só manda tráfego para quem está
   * pronto; sem banco configurado (desenvolvimento) o estado é "disabled", não falha.
   */
  @Get('health/ready')
  @SkipThrottle()
  async ready() {
    if (!this.sequelize) {
      return { status: 'ok', database: 'disabled' as const };
    }
    try {
      await this.sequelize.query('SELECT 1');
      return { status: 'ok', database: 'up' as const };
    } catch {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        database: 'down',
      });
    }
  }

  @Get('system/context')
  context() {
    return {
      product: 'Kairya',
      architecture: 'modular-monolith',
      apiVersion: 'v1',
      capabilities: [
        'exam-subject-validation',
        'study-next-activity',
        'session-transition',
        'ai-tutor-chat',
      ],
    };
  }
}
