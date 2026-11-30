import type {
  AnalyticsKind,
  AnalyticsUnit,
  DashboardScope,
} from '../admin/analytics.js';
import type { Facts } from '../admin/kpis.js';

/** Dados crus de uma análise: dias com valor, horas do dia ou categorias com valor. */
export type AnalyticsRaw =
  | {
      shape: 'daily';
      unit: AnalyticsUnit;
      name: string;
      rows: { day: string; value: number }[];
    }
  | {
      shape: 'hourly';
      unit: AnalyticsUnit;
      name: string;
      rows: { hour: number; value: number }[];
    }
  | {
      shape: 'categories';
      unit: AnalyticsUnit;
      name: string;
      rows: { label: string; value: number }[];
    };

export interface DrilldownColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'badge' | 'hours' | 'ms' | 'percent';
}

export type DrilldownCell = string | number | null;

/** Detalhamento de um indicador: as linhas que estão por trás do número. */
export interface DrilldownData {
  id: string;
  title: string;
  columns: DrilldownColumn[];
  rows: { cells: Record<string, DrilldownCell>; to: string | null }[];
  /** Tela onde ver tudo (a lista completa). */
  moreTo: string | null;
  note: string | null;
}

export interface AdminAnalyticsRepository {
  query(
    adminId: string,
    kind: AnalyticsKind,
    days: number,
  ): Promise<AnalyticsRaw>;
  /** Números do painel que vêm do banco (os de desempenho vêm da memória da API). */
  facts(adminId: string, scope: DashboardScope): Promise<Facts>;
  /** `null` quando o indicador não tem detalhamento no banco. */
  drilldown(adminId: string, id: string): Promise<DrilldownData | null>;
  /** Tempo de uma consulta simples, em ms. */
  ping(adminId: string): Promise<number>;
}

export const ADMIN_ANALYTICS_REPOSITORY = Symbol('ADMIN_ANALYTICS_REPOSITORY');
