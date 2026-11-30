import { describe, expect, it } from 'vitest';
import { DASHBOARD_SCOPES } from './analytics.js';
import { KPI_IDS, buildKpis, type Facts } from './kpis.js';

const by = (scope: Parameters<typeof buildKpis>[0], facts: Facts) =>
  Object.fromEntries(buildKpis(scope, facts).map((kpi) => [kpi.id, kpi]));

describe('indicadores dos painéis', () => {
  it('todo painel tem indicadores, com ids únicos e prefixados pelo painel', () => {
    const ids = DASHBOARD_SCOPES.flatMap((scope) =>
      buildKpis(scope, {}).map((kpi) => {
        expect(kpi.id.startsWith(`${scope}.`)).toBe(true);
        return kpi.id;
      }),
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(KPI_IDS).toEqual(ids);
    expect(ids.length).toBeGreaterThan(30);
  });

  it('sem nenhum dado, nada fica em alerta', () => {
    for (const scope of DASHBOARD_SCOPES) {
      expect(buildKpis(scope, {}).every((kpi) => kpi.status === 'ok')).toBe(
        true,
      );
    }
  });

  describe('geral (desempenho e uso)', () => {
    const base: Facts = {
      requests24h: 14_400,
      uptimeSec: 86_400,
      errors5xx24h: 0,
      errorRatePct: 0,
      p95Ms: 120,
      p50Ms: 25,
      memoryMb: 300,
      memoryPct: 40,
      dbMs: 4,
      dau: 10,
      wau: 30,
      mau: 40,
      activationPct: 55,
    };

    it('calcula requisições por minuto e engajamento (ativos hoje ÷ mês)', () => {
      const k = by('general', base);
      expect(k['general.requests']?.hint).toBe('10 por minuto em média');
      expect(k['general.stickiness']?.value).toBe(25);
      expect(k['general.active-today']?.hint).toBe('30 na semana · 40 no mês');
    });

    it('Web Vitals: p75 com a faixa do Google, e neutro sem medição', () => {
      const k = by('general', {
        ...base,
        vitalLCPP75: 3_000,
        vitalLCPCount: 40,
        vitalINPP75: 600,
        vitalINPCount: 40,
        vitalCLSP75: 0.0512,
        vitalCLSCount: 40,
      });
      expect(k['general.vital-lcp']).toMatchObject({
        value: 3000,
        unit: 'ms',
        status: 'instavel',
        hint: 'p75 de 40 medições nos navegadores',
      });
      expect(k['general.vital-inp']?.status).toBe('critico');
      expect(k['general.vital-cls']).toMatchObject({
        value: 0.051,
        status: 'ok',
      });
      expect(by('general', base)['general.vital-lcp']).toMatchObject({
        status: 'ok',
        hint: 'Sem medições nas últimas 24 h',
      });
    });

    it('usa a janela real quando a API subiu há pouco', () => {
      const k = by('general', { ...base, requests24h: 120, uptimeSec: 600 });
      expect(k['general.requests']?.hint).toBe('12 por minuto em média');
    });

    it.each([
      ['general.errors', { errorRatePct: 1 }, 'instavel'],
      ['general.errors', { errorRatePct: 5 }, 'critico'],
      ['general.latency', { p95Ms: 800 }, 'instavel'],
      ['general.latency', { p95Ms: 2000 }, 'critico'],
      ['general.memory', { memoryPct: 75 }, 'instavel'],
      ['general.memory', { memoryPct: 90 }, 'critico'],
      ['general.database', { dbMs: 100 }, 'instavel'],
      ['general.database', { dbMs: 500 }, 'critico'],
    ])('%s com %j fica %s', (id, patch, status) => {
      expect(by('general', { ...base, ...patch })[id]?.status).toBe(status);
    });

    it('engajamento sem ativos no mês é zero, não divisão por zero', () => {
      expect(
        by('general', { ...base, mau: 0 })['general.stickiness']?.value,
      ).toBe(0);
    });
  });

  describe('suporte', () => {
    it('aberto é atenção, fora do prazo é crítico', () => {
      expect(by('support', { open: 2 })['support.open']?.status).toBe(
        'instavel',
      );
      expect(
        by('support', { open: 2, overdue: 1 })['support.open']?.status,
      ).toBe('critico');
      expect(by('support', { overdue: 1 })['support.overdue']?.status).toBe(
        'critico',
      );
    });

    it('primeira resposta: 8 h atenção, 24 h crítico', () => {
      expect(
        by('support', { firstResponseHours: 7.9 })['support.first-response']
          ?.status,
      ).toBe('ok');
      expect(
        by('support', { firstResponseHours: 8 })['support.first-response']
          ?.status,
      ).toBe('instavel');
      expect(
        by('support', { firstResponseHours: 24 })['support.first-response']
          ?.status,
      ).toBe('critico');
    });
  });

  describe('denúncias, feedback, usuários e auditoria', () => {
    it('denúncias: atenção até 4 e crítico a partir de 5', () => {
      const at = (n: number) =>
        by('reports', { open: n })['reports.open']?.status;
      expect([at(0), at(4), at(5)]).toEqual(['ok', 'instavel', 'critico']);
    });

    it('reincidentes e bloqueios sexuais chamam atenção', () => {
      const k = by('reports', { repeatAuthors: 1, sexual30: 2 });
      expect(k['reports.repeat']?.status).toBe('instavel');
      expect(k['reports.sexual30']?.status).toBe('instavel');
    });

    it('feedback novo e falhas em aberto chamam atenção', () => {
      const k = by('feedback', { new: 1, bugsOpen: 2 });
      expect(k['feedback.new']?.status).toBe('instavel');
      expect(k['feedback.bugs']?.status).toBe('instavel');
    });

    it('e-mail pendente em mais da metade das contas chama atenção', () => {
      expect(
        by('users', { total: 100, pendingEmail: 51 })['users.pending-email']
          ?.status,
      ).toBe('instavel');
      expect(
        by('users', { total: 100, pendingEmail: 50 })['users.pending-email']
          ?.status,
      ).toBe('ok');
      expect(
        by('users', { total: 0, pendingEmail: 0 })['users.pending-email']
          ?.status,
      ).toBe('ok');
    });

    it('pluraliza e leva às listas certas', () => {
      const k = by('users', { total: 3, new7: 1 });
      expect(k['users.total']?.hint).toBe('1 nova nos últimos 7 dias');
      expect(k['users.suspended']?.to).toBe('/usuarios/lista?status=SUSPENDED');
      expect(by('audit', {})['audit.last']?.unit).toBe('hours');
    });
  });

  describe('aprendizado e conteúdo', () => {
    it('calcula o acerto e soma as duas filas de curadoria', () => {
      const k = by('learning', {
        answers30: 40,
        correct30: 30,
        catalogReview: 2,
        knowledgeReview: 1,
        studyHours30: 12.345,
      });
      expect(k['learning.accuracy']?.value).toBe(75);
      expect(k['learning.curation']?.value).toBe(3);
      expect(k['learning.curation']?.status).toBe('instavel');
      expect(k['learning.curation']?.to).toBe('/curadoria');
      expect(k['learning.study-time']?.value).toBe(12.3);
    });

    it('sem respostas o acerto é 0, não divisão por zero', () => {
      expect(by('learning', {})['learning.accuracy']?.value).toBe(0);
    });

    it.each([
      ['learning.documents', { docsFailed: 1 }],
      ['learning.materials', { importsFailed30: 2 }],
    ])('%s fica em atenção com falha', (id, facts) => {
      expect(by('learning', facts)[id]?.status).toBe('instavel');
    });
  });

  describe('pagamentos', () => {
    it('separa quem tem acesso pago por plano e alerta assinatura parada', () => {
      const k = by('billing', {
        paying: 5,
        payingPro: 3,
        payingApex: 2,
        stuck: 1,
      });
      expect(k['billing.paying']).toMatchObject({
        value: 5,
        hint: '3 Pro · 2 Apex',
      });
      expect(k['billing.stuck']?.status).toBe('instavel');
      expect(k['billing.past-due']?.status).toBe('ok');
    });
  });
});
