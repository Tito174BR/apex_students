import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { validateWebVitals } from '../../core/admin/web-vitals.js';
import { ROUTE_LIMITS } from '../../platform/http/throttling.js';
import { webVitals } from '../../platform/observability/request-metrics.js';

/**
 * Web Vitals do app (BR-ADMIN-008). Sem login: o navegador manda com `sendBeacon` ao sair da
 * página, quando nem sempre há token. Só números de desempenho, nada que identifique quem enviou.
 */
@Controller('metrics')
export class WebVitalsController {
  @Post('web-vitals')
  @HttpCode(204)
  @Throttle(ROUTE_LIMITS.webVitals)
  record(@Body() body: unknown): void {
    let samples;
    try {
      samples = validateWebVitals(body);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const now = Date.now();
    for (const sample of samples) webVitals.record(sample, now);
  }
}
