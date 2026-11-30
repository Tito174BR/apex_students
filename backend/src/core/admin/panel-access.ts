// BR-ADMIN-007: acesso ao painel por área, sem papéis intermediários. ADMIN vê tudo;
// outra conta vê só as áreas que um admin com a área "access" liberou para ela.

export const PANEL_AREAS = [
  'dashboard',
  'users',
  'support',
  'reports',
  'feedback',
  'emails',
  'terms',
  'recommendations',
  'content',
  'closed_beta',
  'audit',
  'access',
  'ml',
  'billing',
] as const;
export type PanelArea = (typeof PANEL_AREAS)[number];

export const PANEL_AREA_LABELS: Record<PanelArea, string> = {
  dashboard: 'Dashboards e métricas',
  users: 'Usuários (ver, suspender, reativar)',
  support: 'Suporte (tickets)',
  reports: 'Denúncias',
  feedback: 'Feedback',
  emails: 'E-mails enviados',
  terms: 'Termos de Uso (publicar nova versão)',
  recommendations: 'Recomendações de estudo (aprovar links)',
  content:
    'Conteúdo (revisar materiais enviados, lacunas, curadoria e pesquisa do catálogo)',
  closed_beta: 'Closed beta',
  audit: 'Auditoria',
  access: 'Acessos ao painel',
  ml: 'Modelo de acerto (treinar; só ADMIN promove)',
  billing: 'Pagamentos (ver assinaturas, reconsultar, cancelar, lembrar)',
};

export interface PanelActor {
  role: string;
  status: string;
  emailVerifiedAt: string | null;
}

/** Áreas que a conta usa agora: nenhuma se não estiver ativa e com e-mail confirmado. */
export function panelAreasOf(
  actor: PanelActor,
  granted: readonly string[],
): PanelArea[] {
  if (actor.status !== 'ACTIVE' || actor.emailVerifiedAt === null) return [];
  if (actor.role === 'ADMIN') return [...PANEL_AREAS];
  return PANEL_AREAS.filter((area) => granted.includes(area));
}

/** Lista vinda do painel: só áreas conhecidas, sem repetição; vazia revoga o acesso. */
export function validatePanelAreas(value: unknown): PanelArea[] {
  if (
    !Array.isArray(value) ||
    value.some((area) => !PANEL_AREAS.includes(area as PanelArea))
  ) {
    throw new Error('Área do painel inválida.');
  }
  return PANEL_AREAS.filter((area) => value.includes(area));
}

export type PanelGrantRejection = 'SELF' | 'ADMIN' | 'NOT_ACTIVE';

/** Ninguém mexe no próprio acesso nem no de ADMIN (esse é do `admin:promote`). */
export function canGrantPanelAccess(input: {
  actorId: string;
  target: {
    id: string;
    role: string;
    status: string;
    emailVerifiedAt: string | null;
  };
}): { ok: true } | { ok: false; reason: PanelGrantRejection } {
  if (input.target.id === input.actorId) return { ok: false, reason: 'SELF' };
  if (input.target.role === 'ADMIN' || input.target.role === 'SERVICE') {
    return { ok: false, reason: 'ADMIN' };
  }
  if (
    input.target.status !== 'ACTIVE' ||
    input.target.emailVerifiedAt === null
  ) {
    return { ok: false, reason: 'NOT_ACTIVE' };
  }
  return { ok: true };
}
