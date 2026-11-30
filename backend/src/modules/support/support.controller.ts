import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { SupportService } from './support.service.js';

/** Contato público (BR-SUPPORT-001): sem login, porque quem está suspenso também precisa falar com a equipe. */
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('tickets')
  @HttpCode(201)
  @Throttle(ROUTE_LIMITS.supportTicket)
  open(@Body() body: Record<string, unknown>) {
    return this.support.open(body ?? {});
  }
}
