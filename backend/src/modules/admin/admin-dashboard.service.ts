import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type AnalyticsKind,
  type AnalyticsSeries,
  type DashboardScope,
  fillDaily,
  fillHours,
  isMetricKind,
  KINDS_BY_SCOPE,
  metricSeries,
  validateAnalyticsKind,
  validatePeriodDays,
  validateScope,
} from '../../core/admin/analytics.js';
import {
  PERFORMANCE_DRILLDOWN_IDS,
  VITAL_DRILLDOWN_IDS,
  performanceDrilldown,
  webVitalDrilldown,
} from '../../core/admin/drilldown.js';
import { KPI_IDS, buildKpis, type Facts } from '../../core/admin/kpis.js';
import {
  errorRatePct,
  type RequestMetrics,
} from '../../core/admin/performance.js';
import {
  ADMIN_ANALYTICS_REPOSITORY,
  type AdminAnalyticsRepository,
} from '../../core/ports/admin-analytics-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import {
  CONTENT_IMPORT_REPOSITORY,
  type ContentImportRepository,
} from '../../core/ports/content-import-repository.js';
import { validateReason } from '../../core/admin/admin-policy.js';
import { UUID_PATTERN } from '../../core/shared/uuid.js';

import {
  WEB_VITALS,
  type WebVital,
  type WebVitalsMetrics,
} from '../../core/admin/web-vitals.js';

export const REQUEST_METRICS = Symbol('REQUEST_METRICS');
export const SYSTEM_READER = Symbol('SYSTEM_READER');
export const WEB_VITALS_METRICS = Symbol('WEB_VITALS_METRICS');
export type SystemReader = () => {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  limitBytes: number;
  uptimeSec: number;
};

/** Indicadores, análises e detalhamentos dos painéis (BR-ADMIN-008 e 009): só leitura. */
@Injectable()
export class AdminDashboardService {
  constructor(
    @Inject(ADMIN_ANALYTICS_REPOSITORY)
    private readonly analytics: AdminAnalyticsRepository | null,
    @Inject(REQUEST_METRICS) private readonly metrics: RequestMetrics,
    @Inject(SYSTEM_READER) private readonly system: SystemReader,
    @Optional()
    @Inject(CONTENT_IMPORT_REPOSITORY)
    private readonly imports: ContentImportRepository | null = null,
    @Optional()
    @Inject(WEB_VITALS_METRICS)
    private readonly vitals: WebVitalsMetrics | null = null,
  ) {}

  /** BR-IMPORT-005: assuntos que os alunos pediram e o catálogo não tem, sem identificar a conta. */
  async importGaps(account: AuthAccount, query: { days?: unknown }) {
    if (!this.imports) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    const days = validatePeriodDays(query.days);
    return { days, items: await this.imports.gaps(account.id, days) };
  }

  /** BR-IMPORT-006: estruturas que os alunos consentiram em mostrar, sem identificar a conta. */
  async importSuggestions(account: AuthAccount, query: { days?: unknown }) {
    if (!this.imports) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    const days = validatePeriodDays(query.days);
    return { days, items: await this.imports.suggestions(account.id, days) };
  }

  /** BR-IMPORT-010: material enviado, com o aluno e o texto, para a equipe revisar. */
  async contentImport(account: AuthAccount, id: string) {
    const imports = this.requireImports();
    if (!UUID_PATTERN.test(id)) throw new BadRequestException('id inválido.');
    const found = await imports.forReview(account.id, id);
    if (!found) throw new NotFoundException('Material não encontrado.');
    return found;
  }

  /** BR-IMPORT-010: aprova ou não o material para a base; só marca, com motivo auditado. */
  async reviewContentImport(account: AuthAccount, id: string, body: unknown) {
    const imports = this.requireImports();
    const input = (body ?? {}) as { status?: unknown; reason?: unknown };
    if (input.status !== 'APPROVED' && input.status !== 'REJECTED')
      throw new BadRequestException('status deve ser APPROVED ou REJECTED.');
    if (!UUID_PATTERN.test(id)) throw new BadRequestException('id inválido.');
    let reason: string;
    try {
      reason = validateReason(input.reason);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    if (!(await imports.review(account.id, id, input.status, reason)))
      throw new NotFoundException('Material não encontrado.');
    return this.contentImport(account, id);
  }

  private requireImports(): ContentImportRepository {
    if (!this.imports) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    return this.imports;
  }

  async dashboard(account: AuthAccount, scopeInput: unknown, now = new Date()) {
    const repository = this.repo();
    let scope;
    try {
      scope = validateScope(scopeInput);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    requireScopeArea(account, scope);
    const facts: Facts = await repository.facts(account.id, scope);
    if (scope === 'general') {
      Object.assign(facts, await this.performanceFacts(account.id, now));
    }
    return {
      scope,
      generatedAt: now.toISOString(),
      kpis: buildKpis(scope, facts),
    };
  }

  async series(
    account: AuthAccount,
    kind: string,
    query: { days?: unknown },
    now = new Date(),
  ): Promise<AnalyticsSeries> {
    const repository = this.repo();
    let valid: AnalyticsKind;
    try {
      valid = validateAnalyticsKind(kind);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    requireScopeArea(
      account,
      (KINDS_BY_SCOPE.billing as readonly string[]).includes(valid)
        ? 'billing'
        : 'general',
    );
    if (isMetricKind(valid)) {
      return metricSeries(valid, this.metrics.snapshot(now.getTime()), now);
    }
    const days = validatePeriodDays(query.days);
    const raw = await repository.query(account.id, valid, days);
    const base = {
      kind: valid,
      days,
      unit: raw.unit,
      generatedAt: now.toISOString(),
    };
    if (raw.shape === 'daily') {
      const filled = fillDaily(raw.rows, now, days);
      return {
        ...base,
        categories: filled.categories,
        series: [{ name: raw.name, data: filled.data }],
      };
    }
    if (raw.shape === 'hourly') {
      const filled = fillHours(raw.rows);
      return {
        ...base,
        categories: filled.categories,
        series: [{ name: raw.name, data: filled.data }],
      };
    }
    return {
      ...base,
      categories: raw.rows.map((row) => row.label),
      series: [{ name: raw.name, data: raw.rows.map((row) => row.value) }],
    };
  }

  async drilldown(account: AuthAccount, id: string, now = new Date()) {
    const repository = this.repo();
    if (!KPI_IDS.includes(id)) {
      throw new NotFoundException('Indicador desconhecido.');
    }
    // Detalhe financeiro exige a área Pagamentos, como o painel (BR-ADMIN-010).
    if (id.startsWith('billing.')) requireScopeArea(account, 'billing');
    if ((VITAL_DRILLDOWN_IDS as readonly string[]).includes(id)) {
      const vital = id as (typeof VITAL_DRILLDOWN_IDS)[number];
      const name = vital
        .slice('general.vital-'.length)
        .toUpperCase() as WebVital;
      return webVitalDrilldown(
        vital,
        this.vitals?.p75(name, now.getTime()) ?? null,
      );
    }
    const performance = (
      PERFORMANCE_DRILLDOWN_IDS as readonly string[]
    ).includes(id);
    if (performance) {
      return performanceDrilldown(
        id as (typeof PERFORMANCE_DRILLDOWN_IDS)[number],
        this.metrics.snapshot(now.getTime()),
        this.system(),
      );
    }
    const data = await repository.drilldown(account.id, id);
    if (!data)
      throw new NotFoundException('Sem detalhamento para este indicador.');
    return data;
  }

  /** Desempenho da API (memória do processo) e do banco (uma consulta simples). */
  private async performanceFacts(adminId: string, now: Date): Promise<Facts> {
    const { totals } = this.metrics.snapshot(now.getTime());
    const system = this.system();
    return {
      requests24h: totals.requests,
      errors5xx24h: totals.errors5xx,
      errorRatePct: errorRatePct(totals.requests, totals.errors5xx),
      p50Ms: totals.p50,
      p95Ms: totals.p95,
      memoryMb: Math.round(system.rssBytes / 1_048_576),
      memoryPct: Math.round((system.rssBytes / system.limitBytes) * 100),
      dbMs: await this.repo().ping(adminId),
      uptimeSec: system.uptimeSec,
      ...Object.fromEntries(
        WEB_VITALS.flatMap((name) => {
          const p75 = this.vitals?.p75(name, now.getTime());
          return p75
            ? [
                [`vital${name}P75`, p75.value],
                [`vital${name}Count`, p75.count],
              ]
            : [];
        }),
      ),
    };
  }

  private repo(): AdminAnalyticsRepository {
    if (!this.analytics) {
      throw new ServiceUnavailableException('O painel exige o banco de dados.');
    }
    return this.analytics;
  }
}

/** Números financeiros exigem, além do Painel, a área Pagamentos (BR-ADMIN-010). */
function requireScopeArea(account: AuthAccount, scope: DashboardScope): void {
  if (scope === 'billing' && !account.panelAreas.includes('billing')) {
    throw new ForbiddenException({
      code: 'PANEL_AREA_DENIED',
      message: 'Sua conta não tem acesso a esta área do painel.',
    });
  }
}
