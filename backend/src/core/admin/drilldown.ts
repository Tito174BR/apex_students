// Detalhamento dos indicadores de desempenho (BR-ADMIN-008): as rotas por trás dos números,
// montadas a partir da memória da API. Os demais indicadores vêm do banco.
import type { DrilldownData } from '../ports/admin-analytics-repository.js';
import type { PerformanceSnapshot, RouteStats } from './performance.js';
import { WEB_VITAL_THRESHOLDS, type WebVital } from './web-vitals.js';

export interface SystemFigures {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  limitBytes: number;
  uptimeSec: number;
}

export const PERFORMANCE_DRILLDOWN_IDS = [
  'general.requests',
  'general.errors',
  'general.latency',
  'general.memory',
] as const;

const TOP = 10;
const mb = (bytes: number) => `${Math.round(bytes / 1_048_576)} MB`;

function duration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

function routeTable(
  id: string,
  title: string,
  routes: RouteStats[],
  columns: DrilldownData['columns'],
  note: string,
): DrilldownData {
  return {
    id,
    title,
    columns,
    rows: routes.slice(0, TOP).map((route) => ({
      cells: {
        route: route.route,
        requests: route.requests,
        errors5xx: route.errors5xx,
        errors4xx: route.errors4xx,
        p50: route.p50,
        p95: route.p95,
      },
      to: null,
    })),
    moreTo: null,
    note,
  };
}

const ROUTE = { key: 'route', label: 'Rota', type: 'text' } as const;
const num = (key: string, label: string) =>
  ({ key, label, type: 'number' }) as const;
const ms = (key: string, label: string) =>
  ({ key, label, type: 'ms' }) as const;

export function performanceDrilldown(
  id: (typeof PERFORMANCE_DRILLDOWN_IDS)[number],
  snapshot: PerformanceSnapshot,
  system: SystemFigures,
): DrilldownData {
  const note =
    'Medição desta réplica da API nas últimas 24 h (zera ao reiniciar).';
  const routes = snapshot.routes;
  switch (id) {
    case 'general.requests':
      return routeTable(
        id,
        'Rotas mais chamadas',
        [...routes].sort((a, b) => b.requests - a.requests),
        [
          ROUTE,
          num('requests', 'Requisições'),
          num('errors5xx', 'Erros 5xx'),
          ms('p95', 'p95'),
        ],
        note,
      );
    case 'general.errors':
      return routeTable(
        id,
        'Rotas com mais erros',
        routes
          .filter((r) => r.errors5xx + r.errors4xx > 0)
          .sort(
            (a, b) => b.errors5xx - a.errors5xx || b.errors4xx - a.errors4xx,
          ),
        [
          ROUTE,
          num('errors5xx', 'Erros 5xx'),
          num('errors4xx', 'Erros 4xx'),
          num('requests', 'Requisições'),
        ],
        `${note} 4xx são erros do pedido (login errado, dados inválidos); 5xx são falhas do servidor.`,
      );
    case 'general.latency':
      return routeTable(
        id,
        'Rotas mais lentas (p95)',
        [...routes].sort((a, b) => b.p95 - a.p95),
        [
          ROUTE,
          ms('p95', 'p95'),
          ms('p50', 'Mediana'),
          num('requests', 'Requisições'),
        ],
        `${note} O p95 é o tempo abaixo do qual ficam 95% das respostas.`,
      );
    case 'general.memory': {
      const rows: [string, string][] = [
        ['Memória residente (RSS)', mb(system.rssBytes)],
        ['Heap em uso', mb(system.heapUsedBytes)],
        ['Heap reservada', mb(system.heapTotalBytes)],
        ['Limite do contêiner', mb(system.limitBytes)],
        ['Tempo no ar', duration(system.uptimeSec)],
      ];
      return {
        id,
        title: 'Memória do processo da API',
        columns: [
          { key: 'item', label: 'Item', type: 'text' },
          { key: 'value', label: 'Valor', type: 'text' },
        ],
        rows: rows.map(([item, value]) => ({
          cells: { item, value },
          to: null,
        })),
        moreTo: null,
        note: 'Crescimento contínuo sem queda indica vazamento de memória.',
      };
    }
  }
}

export const VITAL_DRILLDOWN_IDS = [
  'general.vital-lcp',
  'general.vital-inp',
  'general.vital-cls',
] as const;

/** Web Vitals não têm rota por trás: o detalhe é o p75, a amostra e as faixas do Google. */
export function webVitalDrilldown(
  id: (typeof VITAL_DRILLDOWN_IDS)[number],
  p75: { value: number; count: number } | null,
): DrilldownData {
  const name = id.slice('general.vital-'.length).toUpperCase() as WebVital;
  const { warn, critical } = WEB_VITAL_THRESHOLDS[name];
  const fmt = (v: number) =>
    name === 'CLS'
      ? String(Math.round(v * 1000) / 1000)
      : `${Math.round(v)} ms`;
  const rows: [string, string][] = [
    ['p75 (24 h)', p75 ? fmt(p75.value) : 'Sem medições'],
    ['Medições', String(p75?.count ?? 0)],
    ['Bom até', fmt(warn)],
    ['Ruim a partir de', fmt(critical)],
  ];
  return {
    id,
    title: `Web Vital ${name}`,
    columns: [
      { key: 'item', label: 'Item', type: 'text' },
      { key: 'value', label: 'Valor', type: 'text' },
    ],
    rows: rows.map(([item, value]) => ({ cells: { item, value }, to: null })),
    moreTo: null,
    note: 'Medido nos navegadores, guardado na memória desta réplica (zera ao reiniciar).',
  };
}
