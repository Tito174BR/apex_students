import type { PerformanceSnapshot } from './performance.js';

// Análises do painel (BR-ADMIN-007): séries por dia e distribuições. Regras puras: quais
// análises existem, que períodos valem e como preencher os dias sem ocorrência.

export const DASHBOARD_SCOPES = [
  'general',
  'users',
  'support',
  'reports',
  'feedback',
  'audit',
  'learning',
  'billing',
] as const;
export type DashboardScope = (typeof DASHBOARD_SCOPES)[number];

export function validateScope(value: unknown): DashboardScope {
  if (value === undefined || value === '') return 'general';
  if (!DASHBOARD_SCOPES.includes(value as DashboardScope)) {
    throw new Error('Painel desconhecido.');
  }
  return value as DashboardScope;
}

/** Análises de cada painel. Os nomes `perf-*` vêm da memória da API; os demais, do banco. */
export const KINDS_BY_SCOPE = {
  general: [
    'perf-requests',
    'perf-latency',
    'perf-memory',
    'logins',
    'activity-hours',
    'devices',
    'feature-usage',
    'funnel',
    'ai-tokens',
    'ai-operations',
  ],
  users: [
    'signups',
    'plans',
    'user-status',
    'age-groups',
    'retention',
    'email-verified',
  ],
  support: [
    'tickets-daily',
    'ticket-categories',
    'ticket-status',
    'first-response-daily',
  ],
  reports: ['reports-daily', 'report-outcomes', 'safety-kinds', 'safety-daily'],
  feedback: [
    'feedback-daily',
    'feedback-categories',
    'feedback-status',
    'feedback-pages',
  ],
  audit: [
    'actions-daily',
    'actions-by-type',
    'actions-by-admin',
    'actions-by-target',
  ],
  learning: [
    'study-sessions-daily',
    'subject-accuracy',
    'subject-study-time',
    'topic-status',
    'flashcard-boxes',
    'material-imports-daily',
    'material-import-status',
    'document-index-status',
    'catalog-curation',
    'catalog-programs',
    'tutor-daily',
    'ai-errors',
  ],
  billing: [
    'subscriptions-daily',
    'cancellations-daily',
    'subscription-status',
    'subscription-plans',
  ],
} as const satisfies Record<DashboardScope, readonly string[]>;

export type AnalyticsKind = (typeof KINDS_BY_SCOPE)[DashboardScope][number];
export const ANALYTICS_KINDS: readonly AnalyticsKind[] =
  Object.values(KINDS_BY_SCOPE).flat();

export const METRIC_KINDS = [
  'perf-requests',
  'perf-latency',
  'perf-memory',
] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];
export const isMetricKind = (kind: AnalyticsKind): kind is MetricKind =>
  (METRIC_KINDS as readonly string[]).includes(kind);

export function validateAnalyticsKind(value: unknown): AnalyticsKind {
  if (!ANALYTICS_KINDS.includes(value as AnalyticsKind)) {
    throw new Error('Análise desconhecida.');
  }
  return value as AnalyticsKind;
}

export const ANALYTICS_PERIODS = [7, 30, 90] as const;
export const ANALYTICS_DEFAULT_DAYS = 30;

/** Período em dias: só 7, 30 ou 90; qualquer outro valor vira o padrão (30). */
export function validatePeriodDays(value: unknown): number {
  const days = Number(value);
  return (ANALYTICS_PERIODS as readonly number[]).includes(days)
    ? days
    : ANALYTICS_DEFAULT_DAYS;
}

export type AnalyticsUnit =
  'count' | 'tokens' | 'percent' | 'ms' | 'mb' | 'hours';

export interface AnalyticsSeries {
  kind: AnalyticsKind;
  days: number;
  unit: AnalyticsUnit;
  /** Rótulos do eixo (dias "dd/MM" ou nomes das categorias). */
  categories: string[];
  series: { name: string; data: number[] }[];
  generatedAt: string;
}

const SAO_PAULO_OFFSET_MS = 3 * 3_600_000;

/** Data civil de São Paulo (UTC-3 fixo) no formato AAAA-MM-DD. */
export function saoPauloDate(date: Date): string {
  return new Date(date.getTime() - SAO_PAULO_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** Os `days` dias terminando em `now` (hoje incluído), do mais antigo ao mais novo. */
export function lastDays(now: Date, days: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    out.push(saoPauloDate(new Date(now.getTime() - i * 86_400_000)));
  }
  return out;
}

export function dayLabel(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

/** Preenche com 0 os dias sem registro, para o gráfico não pular datas. */
export function fillDaily(
  rows: { day: string; value: number }[],
  now: Date,
  days: number,
): { categories: string[]; data: number[] } {
  const byDay = new Map(rows.map((row) => [row.day, row.value]));
  const range = lastDays(now, days);
  return {
    categories: range.map(dayLabel),
    data: range.map((day) => byDay.get(day) ?? 0),
  };
}

/** Preenche as 24 horas do dia (rótulos "00h" a "23h"), com 0 onde não houve registro. */
export function fillHours(rows: { hour: number; value: number }[]): {
  categories: string[];
  data: number[];
} {
  const byHour = new Map(rows.map((row) => [row.hour, row.value]));
  return {
    categories: Array.from(
      { length: 24 },
      (_, h) => `${String(h).padStart(2, '0')}h`,
    ),
    data: Array.from({ length: 24 }, (_, h) => byHour.get(h) ?? 0),
  };
}

/** Hora do dia em São Paulo ("HH:mm") de um instante em milissegundos. */
export function clockLabel(at: number): string {
  return new Date(at - SAO_PAULO_OFFSET_MS).toISOString().slice(11, 16);
}

/** Séries de desempenho (últimas 24 h) a partir da memória da API. */
export function metricSeries(
  kind: MetricKind,
  snapshot: PerformanceSnapshot,
  now: Date,
): AnalyticsSeries {
  const categories = snapshot.points.map((point) => clockLabel(point.start));
  const base = { kind, days: 1, categories, generatedAt: now.toISOString() };
  if (kind === 'perf-requests') {
    return {
      ...base,
      unit: 'count',
      series: [
        { name: 'Requisições', data: snapshot.points.map((p) => p.requests) },
        { name: 'Erros 5xx', data: snapshot.points.map((p) => p.errors5xx) },
      ],
    };
  }
  if (kind === 'perf-latency') {
    return {
      ...base,
      unit: 'ms',
      series: [
        { name: 'p50', data: snapshot.points.map((p) => p.p50) },
        { name: 'p95', data: snapshot.points.map((p) => p.p95) },
      ],
    };
  }
  return {
    ...base,
    unit: 'mb',
    series: [{ name: 'Memória', data: snapshot.points.map((p) => p.rssMb) }],
  };
}
