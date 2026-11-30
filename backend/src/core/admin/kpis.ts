// Indicadores do topo de cada painel (BR-ADMIN-007). O estado de cada um (ok, atenção,
// crítico) é regra daqui, não da tela: a interface só desenha o que recebe.
import type { DashboardScope } from './analytics.js';
import {
  DB_LATENCY_THRESHOLDS,
  ERROR_RATE_THRESHOLDS,
  MEMORY_THRESHOLDS,
  P95_THRESHOLDS,
  levelByThreshold,
  type Level,
} from './performance.js';
import { WEB_VITAL_THRESHOLDS, type WebVital } from './web-vitals.js';

export type KpiStatus = Level;
export type KpiUnit = 'count' | 'tokens' | 'percent' | 'ms' | 'mb' | 'hours';

/** Nomes de ícones (Lucide) que a interface sabe desenhar. */
export type KpiIcon =
  | 'activity'
  | 'alert-triangle'
  | 'timer'
  | 'memory-stick'
  | 'database'
  | 'users'
  | 'user-plus'
  | 'user-check'
  | 'trending-up'
  | 'target'
  | 'ban'
  | 'mail'
  | 'shield-alert'
  | 'gift'
  | 'inbox'
  | 'clock'
  | 'hourglass'
  | 'reply'
  | 'check-circle'
  | 'flag'
  | 'repeat'
  | 'message-square'
  | 'bug'
  | 'lightbulb'
  | 'heart'
  | 'eye'
  | 'list-checks'
  | 'scale'
  | 'user-cog'
  | 'cpu';

export interface Kpi {
  /** `painel.nome`, usado também no detalhamento (drill-down). */
  id: string;
  label: string;
  value: number;
  unit: KpiUnit;
  status: KpiStatus;
  hint: string;
  icon: KpiIcon;
  /** Rota do painel onde tratar o assunto. */
  to: string | null;
}

/** Números colhidos no banco e na memória da API; chaves ausentes valem 0. */
export type Facts = Record<string, number>;

export const REPORTS_CRITICAL_AT = 5;
export const EMAIL_PENDING_WARN_SHARE = 0.5;
export const FIRST_RESPONSE_WARN_HOURS = 8;
export const FIRST_RESPONSE_CRITICAL_HOURS = 24;
export const REPORT_RESOLUTION_WARN_HOURS = 48;

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const round1 = (n: number) => Math.round(n * 10) / 10;

type Builder = (f: (key: string) => number) => Kpi[];

/** Web Vitals do navegador (p75 das últimas 24 h); sem medição o cartão fica neutro. */
const VITALS: { name: WebVital; label: string; unit: KpiUnit }[] = [
  { name: 'LCP', label: 'Carregamento (LCP)', unit: 'ms' },
  { name: 'INP', label: 'Resposta ao toque (INP)', unit: 'ms' },
  { name: 'CLS', label: 'Estabilidade visual (CLS)', unit: 'count' },
];
const vitalKpis = (f: (key: string) => number): Kpi[] =>
  VITALS.map(({ name, label, unit }) => {
    const count = f(`vital${name}Count`);
    const value = f(`vital${name}P75`);
    const { warn, critical } = WEB_VITAL_THRESHOLDS[name];
    return kpi(
      `general.vital-${name.toLowerCase()}`,
      label,
      unit === 'ms' ? Math.round(value) : Math.round(value * 1000) / 1000,
      unit,
      'eye',
      count
        ? `p75 de ${plural(count, 'medição', 'medições')} nos navegadores`
        : 'Sem medições nas últimas 24 h',
      count ? levelByThreshold(value, warn, critical) : 'ok',
    );
  });

const kpi = (
  id: string,
  label: string,
  value: number,
  unit: KpiUnit,
  icon: KpiIcon,
  hint: string,
  status: KpiStatus = 'ok',
  to: string | null = null,
): Kpi => ({ id, label, value, unit, status, hint, icon, to });

const BUILDERS: Record<DashboardScope, Builder> = {
  general: (f) => {
    const windowMinutes = Math.max(1, Math.min(1_440, f('uptimeSec') / 60));
    const perMinute = round1(f('requests24h') / windowMinutes);
    const stickiness =
      f('mau') > 0 ? Math.round((f('dau') / f('mau')) * 100) : 0;
    return [
      kpi(
        'general.requests',
        'Requisições (24 h)',
        f('requests24h'),
        'count',
        'activity',
        `${perMinute} por minuto em média`,
      ),
      kpi(
        'general.errors',
        'Taxa de erro',
        f('errorRatePct'),
        'percent',
        'alert-triangle',
        `${plural(f('errors5xx24h'), 'erro 5xx', 'erros 5xx')} de ${f('requests24h')}`,
        levelByThreshold(
          f('errorRatePct'),
          ERROR_RATE_THRESHOLDS.warn,
          ERROR_RATE_THRESHOLDS.critical,
        ),
      ),
      kpi(
        'general.latency',
        'Latência p95',
        f('p95Ms'),
        'ms',
        'timer',
        `Mediana de ${f('p50Ms')} ms`,
        levelByThreshold(
          f('p95Ms'),
          P95_THRESHOLDS.warn,
          P95_THRESHOLDS.critical,
        ),
      ),
      kpi(
        'general.memory',
        'Memória da API',
        f('memoryMb'),
        'mb',
        'memory-stick',
        `${f('memoryPct')}% do limite`,
        levelByThreshold(
          f('memoryPct'),
          MEMORY_THRESHOLDS.warn,
          MEMORY_THRESHOLDS.critical,
        ),
      ),
      kpi(
        'general.database',
        'Banco de dados',
        f('dbMs'),
        'ms',
        'database',
        'Tempo de resposta de uma consulta simples',
        levelByThreshold(
          f('dbMs'),
          DB_LATENCY_THRESHOLDS.warn,
          DB_LATENCY_THRESHOLDS.critical,
        ),
      ),
      ...vitalKpis(f),
      kpi(
        'general.active-today',
        'Ativos hoje',
        f('dau'),
        'count',
        'users',
        `${f('wau')} na semana · ${f('mau')} no mês`,
      ),
      kpi(
        'general.stickiness',
        'Engajamento',
        stickiness,
        'percent',
        'trending-up',
        'Ativos hoje ÷ ativos no mês',
      ),
      kpi(
        'general.activation',
        'Ativação',
        f('activationPct'),
        'percent',
        'target',
        'Contas novas (30 dias) que usaram o tutor ou criaram flashcards',
      ),
    ];
  },

  users: (f) => {
    const pendingShare = f('total') > 0 ? f('pendingEmail') / f('total') : 0;
    return [
      kpi(
        'users.total',
        'Contas',
        f('total'),
        'count',
        'users',
        `${plural(f('new7'), 'nova', 'novas')} nos últimos 7 dias`,
        'ok',
        '/usuarios/lista',
      ),
      kpi(
        'users.new7',
        'Novas em 7 dias',
        f('new7'),
        'count',
        'user-plus',
        `${f('new30')} nos últimos 30 dias`,
      ),
      kpi(
        'users.active7',
        'Ativos na semana',
        f('active7'),
        'count',
        'user-check',
        'Entraram nos últimos 7 dias',
      ),
      kpi(
        'users.pending-email',
        'E-mail por confirmar',
        f('pendingEmail'),
        'count',
        'mail',
        'Sem tutor de IA nem escrita no social',
        pendingShare > EMAIL_PENDING_WARN_SHARE ? 'instavel' : 'ok',
      ),
      kpi(
        'users.suspended',
        'Contas suspensas',
        f('suspended'),
        'count',
        'ban',
        'Acesso bloqueado pela moderação',
        'ok',
        '/usuarios/lista?status=SUSPENDED',
      ),
      kpi(
        'users.minors',
        'Menores de 18',
        f('minors'),
        'count',
        'scale',
        'Merecem atenção extra de privacidade (LGPD)',
      ),
      kpi(
        'users.at-risk',
        'Com sinais de risco',
        f('atRisk'),
        'count',
        'shield-alert',
        'Ocorrência de moderação nos últimos 30 dias',
        f('atRisk') > 0 ? 'instavel' : 'ok',
      ),
      kpi(
        'users.beta',
        'Beta ativo',
        f('betaActive'),
        'count',
        'gift',
        `${f('betaEnrolled')} já entraram no programa`,
      ),
    ];
  },

  support: (f) => [
    kpi(
      'support.open',
      'Em aberto',
      f('open'),
      'count',
      'inbox',
      'Pedidos aguardando resposta',
      f('overdue') > 0 ? 'critico' : f('open') > 0 ? 'instavel' : 'ok',
      '/suporte/tickets',
    ),
    kpi(
      'support.overdue',
      'Fora do prazo',
      f('overdue'),
      'count',
      'alert-triangle',
      'Pedidos de LGPD acima de 15 dias',
      f('overdue') > 0 ? 'critico' : 'ok',
      '/suporte/tickets',
    ),
    kpi(
      'support.waiting',
      'Aguardando a pessoa',
      f('waiting'),
      'count',
      'hourglass',
      'Respondidos, esperando retorno',
    ),
    kpi(
      'support.lgpd',
      'Pedidos de LGPD',
      f('lgpdOpen'),
      'count',
      'scale',
      'Em aberto, com prazo de 15 dias',
      f('lgpdOpen') > 0 ? 'instavel' : 'ok',
    ),
    kpi(
      'support.first-response',
      'Primeira resposta',
      f('firstResponseHours'),
      'hours',
      'reply',
      'Média dos tickets dos últimos 30 dias',
      f('firstResponseHours') >= FIRST_RESPONSE_CRITICAL_HOURS
        ? 'critico'
        : f('firstResponseHours') >= FIRST_RESPONSE_WARN_HOURS
          ? 'instavel'
          : 'ok',
    ),
    kpi(
      'support.resolution',
      'Tempo até resolver',
      f('resolutionHours'),
      'hours',
      'clock',
      'Média dos resolvidos nos últimos 30 dias',
    ),
    kpi(
      'support.resolved30',
      'Resolvidos em 30 dias',
      f('resolved30'),
      'count',
      'check-circle',
      'Tickets encerrados no período',
    ),
    kpi(
      'support.new7',
      'Novos em 7 dias',
      f('new7'),
      'count',
      'activity',
      'Pedidos abertos na última semana',
    ),
  ],

  reports: (f) => [
    kpi(
      'reports.open',
      'Abertas',
      f('open'),
      'count',
      'flag',
      'Mensagens aguardando decisão',
      f('open') >= REPORTS_CRITICAL_AT
        ? 'critico'
        : f('open') > 0
          ? 'instavel'
          : 'ok',
      '/denuncias/fila',
    ),
    kpi(
      'reports.resolved30',
      'Decididas em 30 dias',
      f('resolved30'),
      'count',
      'check-circle',
      'Arquivadas ou com suspensão',
    ),
    kpi(
      'reports.suspended30',
      'Autores suspensos',
      f('suspended30'),
      'count',
      'ban',
      'Por denúncia, nos últimos 30 dias',
    ),
    kpi(
      'reports.resolution',
      'Tempo até decidir',
      f('resolutionHours'),
      'hours',
      'clock',
      'Média dos últimos 30 dias',
      f('resolutionHours') >= REPORT_RESOLUTION_WARN_HOURS ? 'instavel' : 'ok',
    ),
    kpi(
      'reports.at-risk',
      'Contas com sinais de risco',
      f('atRisk'),
      'count',
      'shield-alert',
      'Ocorrências nos últimos 30 dias',
      f('atRisk') > 0 ? 'instavel' : 'ok',
    ),
    kpi(
      'reports.contact30',
      'Troca de contato',
      f('contact30'),
      'count',
      'repeat',
      'Bloqueios automáticos em 30 dias',
    ),
    kpi(
      'reports.sexual30',
      'Conteúdo sexual',
      f('sexual30'),
      'count',
      'shield-alert',
      'Bloqueios automáticos em 30 dias',
      f('sexual30') > 0 ? 'instavel' : 'ok',
    ),
    kpi(
      'reports.repeat',
      'Autores reincidentes',
      f('repeatAuthors'),
      'count',
      'user-cog',
      'Com 2 ou mais denúncias',
      f('repeatAuthors') > 0 ? 'instavel' : 'ok',
    ),
  ],

  feedback: (f) => [
    kpi(
      'feedback.new',
      'Novos',
      f('new'),
      'count',
      'message-square',
      'Ainda não lidos',
      f('new') > 0 ? 'instavel' : 'ok',
      '/feedback/caixa',
    ),
    kpi(
      'feedback.bugs',
      'Falhas em aberto',
      f('bugsOpen'),
      'count',
      'bug',
      'Relatos de "algo quebrou" não resolvidos',
      f('bugsOpen') > 0 ? 'instavel' : 'ok',
      '/feedback/caixa',
    ),
    kpi(
      'feedback.read',
      'Lidos',
      f('read'),
      'count',
      'eye',
      'Esperando resolução',
    ),
    kpi(
      'feedback.total30',
      'Recebidos em 30 dias',
      f('total30'),
      'count',
      'activity',
      'Todos os tipos',
    ),
    kpi(
      'feedback.suggestions',
      'Sugestões em 30 dias',
      f('suggestions30'),
      'count',
      'lightbulb',
      'Ideias das pessoas usuárias',
    ),
    kpi(
      'feedback.praise',
      'Elogios',
      f('praisePct'),
      'percent',
      'heart',
      'Parte do feedback dos últimos 30 dias',
    ),
  ],

  audit: (f) => [
    kpi(
      'audit.actions24h',
      'Ações em 24 h',
      f('actions24h'),
      'count',
      'list-checks',
      'Feitas por admins',
    ),
    kpi(
      'audit.actions7d',
      'Ações em 7 dias',
      f('actions7d'),
      'count',
      'activity',
      'Na última semana',
    ),
    kpi(
      'audit.admins7d',
      'Admins ativos',
      f('admins7d'),
      'count',
      'user-cog',
      'Agiram nos últimos 7 dias',
    ),
    kpi(
      'audit.suspensions30',
      'Suspensões em 30 dias',
      f('suspensions30'),
      'count',
      'ban',
      'Contas suspensas pelo painel',
    ),
    kpi(
      'audit.tickets30',
      'Tickets resolvidos',
      f('ticketsResolved30'),
      'count',
      'check-circle',
      'Encerrados nos últimos 30 dias',
    ),
    kpi(
      'audit.last',
      'Última ação',
      f('lastActionHours'),
      'hours',
      'clock',
      'Tempo desde o último registro',
    ),
  ],

  // Pendência que depende de gente (curadoria, documento com falha) fica em atenção até ser tratada.
  learning: (f) => {
    const accuracy =
      f('answers30') > 0
        ? Math.round((f('correct30') / f('answers30')) * 100)
        : 0;
    const pending = f('catalogReview') + f('knowledgeReview');
    return [
      kpi(
        'learning.students',
        'Alunos estudando',
        f('students30'),
        'count',
        'users',
        `${plural(f('sessions30'), 'sessão', 'sessões')} em 30 dias`,
      ),
      kpi(
        'learning.study-time',
        'Horas de estudo',
        round1(f('studyHours30')),
        'hours',
        'clock',
        'Do início à última atividade das sessões, em 30 dias',
      ),
      kpi(
        'learning.accuracy',
        'Acerto nas questões',
        accuracy,
        'percent',
        'target',
        `${f('correct30')} certas de ${f('answers30')} respondidas em 30 dias`,
      ),
      kpi(
        'learning.flashcards',
        'Flashcards revisados',
        f('reviewed7'),
        'count',
        'repeat',
        `Nos últimos 7 dias · ${f('flashcardsDue')} vencidos agora`,
      ),
      kpi(
        'learning.materials',
        'Materiais enviados',
        f('imports30'),
        'count',
        'inbox',
        `${plural(f('importsFailed30'), 'falhou', 'falharam')} na leitura em 30 dias`,
        f('importsFailed30') > 0 ? 'instavel' : 'ok',
      ),
      kpi(
        'learning.documents',
        'Documentos indexados',
        f('docsReady'),
        'count',
        'database',
        `${f('docsPending')} na fila · ${f('docsFailed')} com falha`,
        f('docsFailed') > 0 ? 'instavel' : 'ok',
      ),
      kpi(
        'learning.catalog',
        'Programas publicados',
        f('programs'),
        'count',
        'list-checks',
        `${f('topics')} assuntos ativos`,
      ),
      kpi(
        'learning.curation',
        'Curadoria pendente',
        pending,
        'count',
        'eye',
        `${f('catalogReview')} de catálogo · ${f('knowledgeReview')} de conhecimento`,
        pending > 0 ? 'instavel' : 'ok',
        '/curadoria',
      ),
      kpi(
        'learning.gaps',
        'Lacunas pedidas',
        f('gaps30'),
        'count',
        'lightbulb',
        'Assuntos que os alunos enviaram e o catálogo não tem (30 dias)',
        'ok',
        '/lacunas',
      ),
      kpi(
        'learning.tutor',
        'Perguntas ao tutor',
        f('tutor30'),
        'count',
        'message-square',
        `${plural(f('tutorStudents30'), 'aluno', 'alunos')} em 30 dias`,
      ),
      kpi(
        'learning.ai-failures',
        'Falhas da IA',
        f('aiFailurePct'),
        'percent',
        'alert-triangle',
        `${plural(f('aiFailures30'), 'chamada', 'chamadas')} sem resposta em 30 dias`,
      ),
    ];
  },
  billing: (f) => [
    kpi(
      'billing.paying',
      'Com acesso pago',
      f('paying'),
      'count',
      'user-check',
      `${f('payingPro')} Pro · ${f('payingApex')} Apex`,
    ),
    kpi(
      'billing.awaiting',
      'Aguardando pagamento',
      f('awaiting'),
      'count',
      'clock',
      'Cobrança criada e ainda não paga',
    ),
    kpi(
      'billing.past-due',
      'Em atraso',
      f('pastDue'),
      'count',
      'alert-triangle',
      'A cobrança venceu sem pagamento',
      f('pastDue') > 0 ? 'instavel' : 'ok',
    ),
    kpi(
      'billing.stuck',
      'Sem confirmação',
      f('stuck'),
      'count',
      'hourglass',
      'O serviço de pagamentos não confirmou a criação; reconsulte na conta do aluno',
      f('stuck') > 0 ? 'instavel' : 'ok',
    ),
    kpi(
      'billing.new',
      'Assinaturas iniciadas',
      f('new30'),
      'count',
      'user-plus',
      'Nos últimos 30 dias',
    ),
    kpi(
      'billing.canceled',
      'Cancelamentos',
      f('canceled30'),
      'count',
      'ban',
      'Nos últimos 30 dias',
    ),
  ],
};

export function buildKpis(scope: DashboardScope, facts: Facts): Kpi[] {
  return BUILDERS[scope]((key) => facts[key] ?? 0);
}

/** Todos os ids de indicadores (cada um tem detalhamento). */
export const KPI_IDS: readonly string[] = (
  Object.keys(BUILDERS) as DashboardScope[]
).flatMap((scope) => buildKpis(scope, {}).map((item) => item.id));
