import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { MINUTE_MS } from '../../platform/http/throttling.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentAccount } from '../auth/current-account.decorator.js';
import { AdminGuard, PanelAreaOf } from './admin.guard.js';
import { SupportService } from '../support/support.service.js';
import { AdminBillingService } from './admin-billing.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminPaymentsService } from './admin-payments.service.js';
import { AdminService } from './admin.service.js';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

type Query_ = Record<string, unknown>;
type Body_ = Record<string, unknown>;

/** Cada rota exige a sua área do painel (BR-ADMIN-007) e as ações ficam na auditoria (BR-ADMIN-004). */
@Controller('admin')
@UseGuards(AuthGuard, AdminGuard)
@Throttle({ default: { limit: 120, ttl: MINUTE_MS } })
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly support: SupportService,
    private readonly dashboard: AdminDashboardService,
    private readonly billing: AdminBillingService,
    private readonly payments: AdminPaymentsService,
  ) {}

  @PanelAreaOf('dashboard')
  @Get('overview')
  overview(@CurrentAccount() account: AuthAccount) {
    return this.admin.overview(account);
  }

  @PanelAreaOf('dashboard')
  @Get('dashboard')
  kpis(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.dashboard.dashboard(account, query.scope);
  }

  @PanelAreaOf('dashboard')
  @Get('drilldown/:id')
  drilldown(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.dashboard.drilldown(account, id);
  }

  @PanelAreaOf('dashboard')
  @Get('analytics/:kind')
  analytics(
    @CurrentAccount() account: AuthAccount,
    @Param('kind') kind: string,
    @Query() query: Query_,
  ) {
    return this.dashboard.series(account, kind, query);
  }

  @PanelAreaOf('content')
  @Get('content-imports/gaps')
  importGaps(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.dashboard.importGaps(account, query);
  }

  @PanelAreaOf('content')
  @Get('content-imports/suggestions')
  importSuggestions(
    @CurrentAccount() account: AuthAccount,
    @Query() query: Query_,
  ) {
    return this.dashboard.importSuggestions(account, query);
  }

  // Mostra o aluno e o texto do material: área própria do conteúdo (BR-IMPORT-010).
  // Declaradas depois de gaps/suggestions para `:id` não capturar esses caminhos.
  @PanelAreaOf('content')
  @Get('content-imports/:id')
  contentImport(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    return this.dashboard.contentImport(account, id);
  }

  @PanelAreaOf('content')
  @Patch('content-imports/:id')
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  reviewContentImport(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.dashboard.reviewContentImport(account, id, body);
  }

  @PanelAreaOf('users')
  @Get('users')
  users(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.admin.listUsers(account, query);
  }

  @PanelAreaOf('users')
  @Get('users/:id')
  user(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.admin.userDetail(account, id);
  }

  @PanelAreaOf('users')
  @Post('users/:id/suspend')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  suspend(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.suspend(account, id, body ?? {});
  }

  @PanelAreaOf('users')
  @Post('users/:id/reactivate')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  reactivate(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.reactivate(account, id, body ?? {});
  }

  @PanelAreaOf('users')
  @Post('users/:id/sessions/revoke')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  revokeSessions(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.revokeSessions(account, id, body ?? {});
  }

  @PanelAreaOf('users')
  @Post('users/:id/mfa/reset')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  resetMfa(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.resetMfa(account, id, body ?? {});
  }

  @PanelAreaOf('billing')
  @Get('users/:id/billing')
  userBilling(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.billing.detail(account, id);
  }

  @PanelAreaOf('billing')
  @Post('users/:id/billing/:action')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  userBillingAction(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() body: Body_,
  ) {
    return this.billing.act(account, id, action, body ?? {});
  }

  @PanelAreaOf('billing')
  @Get('payments/prices')
  paymentPrices() {
    return this.payments.prices();
  }

  @PanelAreaOf('billing')
  @Post('payments/prices')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  createPaymentPrice(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
  ) {
    return this.payments.createPrice(account, body ?? {});
  }

  @PanelAreaOf('billing')
  @Get('payments/integration')
  paymentIntegration() {
    return this.payments.integration();
  }

  @PanelAreaOf('billing')
  @Put('payments/integration')
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  savePaymentIntegration(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
  ) {
    return this.payments.saveIntegration(account, body ?? {});
  }

  @PanelAreaOf('billing')
  @Post('payments/integration/sync-webhook')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  syncPaymentWebhook(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
  ) {
    return this.payments.syncWebhook(account, body ?? {});
  }

  @PanelAreaOf('billing')
  @Get('payments/webhooks')
  paymentWebhooks(@Query() query: Query_) {
    return this.payments.webhooks(query.state);
  }

  @PanelAreaOf('billing')
  @Post('payments/webhooks/:id/retry')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  retryPaymentWebhook(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.payments.retryWebhook(account, id, body ?? {});
  }

  @PanelAreaOf('reports')
  @Get('reports')
  reports(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.admin.reports(account, query);
  }

  @PanelAreaOf('reports')
  @Post('reports/:messageId/:reporterId/resolve')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: MINUTE_MS } })
  resolve(
    @CurrentAccount() account: AuthAccount,
    @Param('messageId') messageId: string,
    @Param('reporterId') reporterId: string,
    @Body() body: Body_,
  ) {
    return this.admin.resolveReport(account, messageId, reporterId, body ?? {});
  }

  @PanelAreaOf('feedback')
  @Get('feedback')
  feedback(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.admin.feedback(account, query);
  }

  // Imagem anexada pelo aluno ao reportar uma questão. `sandbox` e `no-store`: é conteúdo de
  // terceiros, então nunca roda nada nem fica em cache.
  @PanelAreaOf('feedback')
  @Get('feedback/:id/screenshot')
  async feedbackScreenshot(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const image = await this.admin.feedbackScreenshot(account, id);
    response.set({
      'Content-Type': image.contentType,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "sandbox; default-src 'none'",
    });
    return new StreamableFile(image.body);
  }

  @PanelAreaOf('feedback')
  @Patch('feedback/:id')
  setFeedback(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.setFeedbackStatus(account, id, body ?? {});
  }

  @PanelAreaOf('emails')
  @Get('emails')
  sentEmails(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.admin.sentEmails(account, query);
  }

  @PanelAreaOf('emails')
  @Get('emails/:id')
  sentEmail(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.admin.sentEmail(account, id);
  }

  @PanelAreaOf('emails')
  @Post('emails/send')
  @HttpCode(200)
  // Envio sai pelo domínio oficial: teto próprio, bem abaixo do geral da classe.
  @Throttle({ default: { limit: 10, ttl: MINUTE_MS } })
  @UseInterceptors(
    FilesInterceptor('attachments', 5, {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  sendEmail(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
    @UploadedFiles()
    files: { originalname: string; buffer: Buffer; mimetype: string }[],
  ) {
    return this.admin.sendEmail(account, body ?? {}, files ?? []);
  }

  @PanelAreaOf('closed_beta')
  @Get('closed-beta')
  closedBeta(@CurrentAccount() account: AuthAccount) {
    return this.admin.closedBeta(account);
  }

  @PanelAreaOf('closed_beta')
  @Post('closed-beta/invites')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  inviteClosedBeta(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
  ) {
    return this.admin.inviteClosedBeta(account, body ?? {});
  }

  @PanelAreaOf('closed_beta')
  @Post('closed-beta/invites/:id/resend')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  resendClosedBetaInvite(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
  ) {
    return this.admin.resendClosedBetaInvite(account, id);
  }

  @PanelAreaOf('closed_beta')
  @Post('closed-beta/invites/:id/remove')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  removeClosedBeta(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.admin.removeClosedBeta(account, id, body ?? {});
  }

  @PanelAreaOf('closed_beta')
  @Post('closed-beta/end')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  endClosedBeta(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.admin.endClosedBeta(account, body ?? {});
  }

  @PanelAreaOf('closed_beta')
  @Post('closed-beta/gate')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: MINUTE_MS } })
  setClosedBetaGate(
    @CurrentAccount() account: AuthAccount,
    @Body() body: Body_,
  ) {
    return this.admin.setClosedBetaGate(account, body ?? {});
  }

  @PanelAreaOf('support')
  @Get('support/counts')
  supportCounts(@CurrentAccount() account: AuthAccount) {
    return this.support.counts(account);
  }

  @PanelAreaOf('support')
  @Get('support/tickets')
  tickets(@CurrentAccount() account: AuthAccount, @Query() query: Query_) {
    return this.support.list(account, query);
  }

  @PanelAreaOf('support')
  @Get('support/tickets/:id')
  ticket(@CurrentAccount() account: AuthAccount, @Param('id') id: string) {
    return this.support.detail(account, id);
  }

  @PanelAreaOf('support')
  @Post('support/tickets/:id/reply')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  replyTicket(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.support.reply(account, id, body ?? {});
  }

  @PanelAreaOf('support')
  @Patch('support/tickets/:id')
  setTicketStatus(
    @CurrentAccount() account: AuthAccount,
    @Param('id') id: string,
    @Body() body: Body_,
  ) {
    return this.support.setStatus(account, id, body ?? {});
  }

  @PanelAreaOf('audit')
  @Get('actions')
  @SkipThrottle()
  actions(@CurrentAccount() account: AuthAccount) {
    return this.admin.actions(account);
  }

  @PanelAreaOf('access')
  @Get('access')
  panelAccess(@CurrentAccount() account: AuthAccount) {
    return this.admin.panelAccess(account);
  }

  @PanelAreaOf('access')
  @Put('access')
  @Throttle({ default: { limit: 30, ttl: MINUTE_MS } })
  setPanelAccess(@CurrentAccount() account: AuthAccount, @Body() body: Body_) {
    return this.admin.setPanelAccess(account, body ?? {});
  }
}
