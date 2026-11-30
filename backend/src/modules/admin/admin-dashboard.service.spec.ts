import { describe, expect, it, vi } from 'vitest';
import {
  PERFORMANCE_DRILLDOWN_IDS,
  VITAL_DRILLDOWN_IDS,
} from '../../core/admin/drilldown.js';
import { KPI_IDS } from '../../core/admin/kpis.js';
import { RequestMetrics } from '../../core/admin/performance.js';
import { WebVitalsMetrics } from '../../core/admin/web-vitals.js';
import { DRILLDOWNS } from '../../infrastructure/admin/admin-drilldown.js';
import type {
  AdminAnalyticsRepository,
  AnalyticsRaw,
  DrilldownData,
} from '../../core/ports/admin-analytics-repository.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import { AdminDashboardService } from './admin-dashboard.service.js';

const admin = { id: 'a1' } as AuthAccount;
const NOW = new Date('2026-11-02T12:00:00Z');
const SYSTEM = {
  rssBytes: 300 * 1_048_576,
  heapUsedBytes: 100 * 1_048_576,
  heapTotalBytes: 150 * 1_048_576,
  limitBytes: 1_000 * 1_048_576,
  uptimeSec: 3_600,
};

function setup(raw?: AnalyticsRaw, facts: Record<string, number> = {}) {
  const repo = {
    query: vi.fn().mockResolvedValue(raw),
    facts: vi.fn().mockResolvedValue(facts),
    drilldown: vi
      .fn()
      .mockResolvedValue({ id: 'x', rows: [] } as unknown as DrilldownData),
    ping: vi.fn().mockResolvedValue(7),
  } satisfies AdminAnalyticsRepository;
  const metrics = new RequestMetrics();
  return {
    repo,
    metrics,
    service: new AdminDashboardService(repo, metrics, () => SYSTEM),
  };
}

describe('AdminDashboardService', () => {
  describe('indicadores', () => {
    it('painel geral soma o desempenho da API ao que veio do banco', async () => {
      const { service, metrics, repo } = setup(undefined, {
        dau: 4,
        wau: 8,
        mau: 16,
      });
      for (let i = 0; i < 100; i++) {
        metrics.record({
          route: 'GET /a',
          status: i < 2 ? 500 : 200,
          durationMs: 20,
          at: NOW.getTime(),
        });
      }
      const result = await service.dashboard(admin, undefined, NOW);
      const by = Object.fromEntries(result.kpis.map((k) => [k.id, k]));
      expect(result.scope).toBe('general');
      expect(repo.ping).toHaveBeenCalledWith('a1');
      expect(by['general.requests']?.value).toBe(100);
      expect(by['general.errors']).toMatchObject({
        value: 2,
        status: 'instavel',
      });
      expect(by['general.memory']).toMatchObject({ value: 300, unit: 'mb' });
      expect(by['general.database']?.value).toBe(7);
      expect(by['general.active-today']?.value).toBe(4);
      expect(by['general.stickiness']?.value).toBe(25);
    });

    it('os outros painéis só consultam o banco', async () => {
      const { service, repo } = setup(undefined, { open: 3, overdue: 1 });
      const result = await service.dashboard(admin, 'support', NOW);
      expect(repo.facts).toHaveBeenCalledWith('a1', 'support');
      expect(repo.ping).not.toHaveBeenCalled();
      expect(result.kpis.find((k) => k.id === 'support.open')?.status).toBe(
        'critico',
      );
    });

    it('números financeiros exigem a área Pagamentos', async () => {
      const painel = { id: 'a1', panelAreas: ['dashboard'] } as AuthAccount;
      const { service, repo } = setup(undefined, { paying: 3, pastDue: 1 });
      await expect(service.dashboard(painel, 'billing', NOW)).rejects.toThrow(
        'não tem acesso',
      );
      await expect(
        service.series(painel, 'subscription-status', {}, NOW),
      ).rejects.toThrow('não tem acesso');
      expect(repo.facts).not.toHaveBeenCalled();
      expect(repo.query).not.toHaveBeenCalled();

      const financeiro = {
        id: 'a1',
        panelAreas: ['dashboard', 'billing'],
      } as AuthAccount;
      const result = await service.dashboard(financeiro, 'billing', NOW);
      expect(result.kpis.find((k) => k.id === 'billing.past-due')?.status).toBe(
        'instavel',
      );
    });

    it('painel desconhecido é 400', async () => {
      await expect(setup().service.dashboard(admin, 'nope')).rejects.toThrow(
        'desconhecido',
      );
    });
  });

  describe('análises', () => {
    it('série por dia: preenche os dias sem registro', async () => {
      const { service, repo } = setup({
        shape: 'daily',
        unit: 'count',
        name: 'Novas contas',
        rows: [{ day: '2026-11-02', value: 4 }],
      });
      const result = await service.series(admin, 'signups', { days: '7' }, NOW);
      expect(repo.query).toHaveBeenCalledWith('a1', 'signups', 7);
      expect(result.categories).toHaveLength(7);
      expect(result.series[0]?.data).toEqual([0, 0, 0, 0, 0, 0, 4]);
    });

    it('série por hora: sempre 24 pontos', async () => {
      const { service } = setup({
        shape: 'hourly',
        unit: 'count',
        name: 'Entradas',
        rows: [{ hour: 9, value: 5 }],
      });
      const result = await service.series(admin, 'activity-hours', {}, NOW);
      expect(result.categories).toHaveLength(24);
      expect(result.categories[9]).toBe('09h');
      expect(result.series[0]?.data[9]).toBe(5);
    });

    it('categorias vão direto aos rótulos', async () => {
      const { service } = setup({
        shape: 'categories',
        unit: 'count',
        name: 'Contas',
        rows: [
          { label: 'Gratuito', value: 8 },
          { label: 'Pro', value: 2 },
        ],
      });
      const result = await service.series(admin, 'plans', {}, NOW);
      expect(result.days).toBe(30);
      expect(result.categories).toEqual(['Gratuito', 'Pro']);
    });

    it('desempenho sai da memória da API, sem ir ao banco', async () => {
      const { service, metrics, repo } = setup();
      metrics.record({
        route: 'GET /a',
        status: 200,
        durationMs: 40,
        at: NOW.getTime(),
      });
      const requests = await service.series(admin, 'perf-requests', {}, NOW);
      expect(repo.query).not.toHaveBeenCalled();
      expect(requests.categories).toHaveLength(288);
      expect(requests.series.map((s) => s.name)).toEqual([
        'Requisições',
        'Erros 5xx',
      ]);
      expect(requests.series[0]?.data.at(-1)).toBe(1);
      const latency = await service.series(admin, 'perf-latency', {}, NOW);
      expect(latency.unit).toBe('ms');
      expect(latency.series[1]).toMatchObject({ name: 'p95' });
    });

    it('análise desconhecida é 400', async () => {
      await expect(setup().service.series(admin, 'nope', {})).rejects.toThrow(
        'desconhecida',
      );
    });
  });

  describe('detalhamento', () => {
    it('desempenho: rotas mais lentas, calculadas na memória', async () => {
      const { service, metrics, repo } = setup();
      metrics.record({
        route: 'GET /rapida',
        status: 200,
        durationMs: 5,
        at: NOW.getTime(),
      });
      metrics.record({
        route: 'GET /lenta',
        status: 200,
        durationMs: 3_000,
        at: NOW.getTime(),
      });
      const data = await service.drilldown(admin, 'general.latency', NOW);
      expect(repo.drilldown).not.toHaveBeenCalled();
      expect(data.rows[0]?.cells.route).toBe('GET /lenta');
    });

    it('memória: mostra os números do processo', async () => {
      const data = await setup().service.drilldown(
        admin,
        'general.memory',
        NOW,
      );
      expect(data.rows[0]?.cells).toEqual({
        item: 'Memória residente (RSS)',
        value: '300 MB',
      });
    });

    it('web vital: p75 da memória, sem ir ao banco', async () => {
      const { repo } = setup();
      const vitals = new WebVitalsMetrics();
      vitals.record({ name: 'LCP', value: 3_000 }, NOW.getTime());
      const service = new AdminDashboardService(
        repo,
        new RequestMetrics(),
        () => SYSTEM,
        null,
        vitals,
      );
      const data = await service.drilldown(admin, 'general.vital-lcp', NOW);
      expect(repo.drilldown).not.toHaveBeenCalled();
      expect(data.rows[0]?.cells).toEqual({
        item: 'p75 (24 h)',
        value: '3000 ms',
      });
    });

    it('detalhe financeiro exige a área Pagamentos (BR-ADMIN-010)', async () => {
      const { service, repo } = setup();
      const painel = { id: 'a1', panelAreas: ['dashboard'] } as AuthAccount;
      await expect(
        service.drilldown(painel, 'billing.paying', NOW),
      ).rejects.toThrow('não tem acesso');
      expect(repo.drilldown).not.toHaveBeenCalled();
    });

    it('todo indicador tem detalhamento (sem 404 no clique)', () => {
      const handled = new Set<string>([
        ...PERFORMANCE_DRILLDOWN_IDS,
        ...VITAL_DRILLDOWN_IDS,
        ...Object.keys(DRILLDOWNS),
      ]);
      expect(KPI_IDS.filter((id) => !handled.has(id))).toEqual([]);
    });

    it('os demais vão ao banco; id desconhecido é 404', async () => {
      const { service, repo } = setup();
      await service.drilldown(admin, 'support.open', NOW);
      expect(repo.drilldown).toHaveBeenCalledWith('a1', 'support.open');
      await expect(service.drilldown(admin, 'drop.table', NOW)).rejects.toThrow(
        'desconhecido',
      );
    });
  });

  it('sem banco responde 503', async () => {
    const service = new AdminDashboardService(
      null,
      new RequestMetrics(),
      () => SYSTEM,
    );
    await expect(service.dashboard(admin, 'users')).rejects.toThrow(
      'banco de dados',
    );
    await expect(service.series(admin, 'signups', {})).rejects.toThrow(
      'banco de dados',
    );
    await expect(service.drilldown(admin, 'users.total')).rejects.toThrow(
      'banco de dados',
    );
  });
});

describe('importGaps (BR-IMPORT-005)', () => {
  it('lista as lacunas agregadas no período válido (outro valor vira 30)', async () => {
    const gaps = vi
      .fn()
      .mockResolvedValue([
        { term: 'química orgânica', accounts: 3, requests: 4, lastSeenAt: 'x' },
      ]);
    const service = new AdminDashboardService(
      null,
      new RequestMetrics(),
      () => SYSTEM,
      { gaps } as never,
    );
    await expect(service.importGaps(admin, { days: '7' })).resolves.toEqual({
      days: 7,
      items: [
        { term: 'química orgânica', accounts: 3, requests: 4, lastSeenAt: 'x' },
      ],
    });
    await service.importGaps(admin, { days: '365' });
    expect(gaps).toHaveBeenLastCalledWith('a1', 30);
  });
});

describe('importSuggestions (BR-IMPORT-006)', () => {
  it('lista as estruturas sugeridas no período válido', async () => {
    const suggestions = vi.fn().mockResolvedValue([]);
    const service = new AdminDashboardService(
      null,
      new RequestMetrics(),
      () => SYSTEM,
      { suggestions } as never,
    );
    await expect(
      service.importSuggestions(admin, { days: '90' }),
    ).resolves.toEqual({ days: 90, items: [] });
    expect(suggestions).toHaveBeenCalledWith('a1', 90);
  });
});

describe('revisão de material enviado (BR-IMPORT-010)', () => {
  const ID = '7b0c1c1e-8f4a-4d1b-9a56-1f2e3d4c5b6a';
  function withImports() {
    const imports = {
      forReview: vi.fn().mockResolvedValue({ id: ID }),
      review: vi.fn().mockResolvedValue(true),
    };
    const service = new AdminDashboardService(
      null,
      new RequestMetrics(),
      () => SYSTEM,
      imports as never,
    );
    return { imports, service };
  }

  it('grava a decisão com o motivo e devolve o material atualizado', async () => {
    const { imports, service } = withImports();
    await expect(
      service.reviewContentImport(admin, ID, {
        status: 'APPROVED',
        reason: '  material  bom para o catálogo ',
      }),
    ).resolves.toEqual({ id: ID });
    expect(imports.review).toHaveBeenCalledWith(
      'a1',
      ID,
      'APPROVED',
      'material bom para o catálogo',
    );
  });

  it('recusa decisão, id ou motivo inválidos sem gravar', async () => {
    const { imports, service } = withImports();
    const ok = { status: 'REJECTED', reason: 'fora do escopo do produto' };
    await expect(
      service.reviewContentImport(admin, ID, { ...ok, status: 'PENDING' }),
    ).rejects.toThrow('status deve ser');
    await expect(service.reviewContentImport(admin, 'x', ok)).rejects.toThrow(
      'id inválido',
    );
    await expect(
      service.reviewContentImport(admin, ID, { ...ok, reason: '' }),
    ).rejects.toThrow('motivo');
    expect(imports.review).not.toHaveBeenCalled();
  });

  it('material inexistente vira 404', async () => {
    const { imports, service } = withImports();
    imports.forReview.mockResolvedValue(null);
    imports.review.mockResolvedValue(false);
    await expect(service.contentImport(admin, ID)).rejects.toThrow(
      'Material não encontrado',
    );
    await expect(
      service.reviewContentImport(admin, ID, {
        status: 'APPROVED',
        reason: 'motivo suficiente',
      }),
    ).rejects.toThrow('Material não encontrado');
  });
});
