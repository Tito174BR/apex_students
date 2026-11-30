import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { AdminGuard, PanelAreaOf } from '../admin/admin.guard.js';
import { TermsService } from './terms.service.js';

/** Termos vigentes: o texto é público (a tela de cadastro o lê); aceitar exige a conta. */
@Controller('legal')
export class LegalController {
  constructor(private readonly terms: TermsService) {}

  @Get('terms')
  current() {
    return this.terms.current();
  }

  @Post('terms/accept')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  accept(
    @CurrentAccount() account: AuthAccount,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.terms.accept(account, {
      ipAddress: null,
      userAgent: userAgent?.slice(0, 300) ?? null,
    });
  }
}

/** Painel: ver a versão vigente e o histórico, e publicar uma nova (BR-TERMS-001). */
@Controller('admin/terms')
@UseGuards(AuthGuard, AdminGuard)
@PanelAreaOf('terms')
export class TermsAdminController {
  constructor(private readonly terms: TermsService) {}

  @Get()
  view(@CurrentAccount() account: AuthAccount) {
    return this.terms.adminView(account);
  }

  @Post()
  @HttpCode(200)
  publish(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Record<string, unknown>,
  ) {
    return this.terms.publish(account, body);
  }
}
