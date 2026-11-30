// Criação de comunidade por aluno (BR-SOCIAL-015). Regras puras: o serviço confere o limite
// com a contagem do banco e grava; o criador entra como moderador.
import type { AccountRole } from '../ports/auth-repository.js';
import {
  PLAN_CATALOG,
  type SubscriptionPlan,
} from '../subscription/plan-catalog.js';
import { STUDY_GOALS } from '../study/study-plan.js';
import type { StudyGoalId } from '../study/starter-topics.js';
import { analyzeMessage } from './message-safety.js';

export const COMMUNITY_NAME_MIN = 3;
export const COMMUNITY_NAME_MAX = 60;
export const COMMUNITY_DESCRIPTION_MIN = 10;
export const COMMUNITY_DESCRIPTION_MAX = 300;
export const COMMUNITY_RULES_MAX = 5;
export const COMMUNITY_RULE_MAX = 140;
export const COMMUNITY_GOALS_MAX = 3;
/** Comunidades que a conta pode ter criado: do plano (1 gratuito, 2 Pro, 5 Apex); ADMIN sem teto. */
export function communityCreateLimit(
  plan: SubscriptionPlan,
  role: AccountRole,
): number | null {
  return role === 'ADMIN' ? null : PLAN_CATALOG[plan].limits.communitiesCreated;
}

/** Ícones aceitos: a comunidade não tem imagem, e o ícone precisa existir no subset do app. */
export const COMMUNITY_ICONS = [
  'bi-globe2',
  'bi-mortarboard',
  'bi-pencil-square',
  'bi-pc-display',
  'bi-cone-striped',
  'bi-hdd-network',
  'bi-book',
  'bi-calculator',
  'bi-translate',
  'bi-bank',
  'bi-briefcase',
  'bi-heart-pulse',
] as const;
export type CommunityIcon = (typeof COMMUNITY_ICONS)[number];

export interface ValidCommunity {
  name: string;
  description: string;
  icon: CommunityIcon;
  goals: StudyGoalId[];
  rules: string[];
}

const oneLine = (value: unknown) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

export function validateCommunity(
  input: {
    name?: unknown;
    description?: unknown;
    icon?: unknown;
    goals?: unknown;
    rules?: unknown;
  },
  context: { createdCount: number; limit: number | null },
): ValidCommunity {
  if (context.limit !== null && context.createdCount >= context.limit) {
    throw new Error(
      `Seu plano permite criar até ${context.limit} ${context.limit === 1 ? 'comunidade' : 'comunidades'}. Para criar mais, mude de plano.`,
    );
  }
  const name = oneLine(input.name);
  if (name.length < COMMUNITY_NAME_MIN || name.length > COMMUNITY_NAME_MAX) {
    throw new Error(
      `O nome precisa ter de ${COMMUNITY_NAME_MIN} a ${COMMUNITY_NAME_MAX} caracteres.`,
    );
  }
  const description = oneLine(input.description);
  if (
    description.length < COMMUNITY_DESCRIPTION_MIN ||
    description.length > COMMUNITY_DESCRIPTION_MAX
  ) {
    throw new Error(
      `A descrição precisa ter de ${COMMUNITY_DESCRIPTION_MIN} a ${COMMUNITY_DESCRIPTION_MAX} caracteres.`,
    );
  }
  const icon = input.icon ?? 'bi-globe2';
  if (!COMMUNITY_ICONS.includes(icon as CommunityIcon)) {
    throw new Error('Ícone inválido.');
  }
  const goals = Array.isArray(input.goals) ? input.goals : [];
  if (
    goals.length > COMMUNITY_GOALS_MAX ||
    goals.some((goal) => !STUDY_GOALS.includes(goal as StudyGoalId))
  ) {
    throw new Error(`Escolha até ${COMMUNITY_GOALS_MAX} objetivos válidos.`);
  }
  const rules = (Array.isArray(input.rules) ? input.rules : [])
    .map(oneLine)
    .filter(Boolean);
  if (
    rules.length > COMMUNITY_RULES_MAX ||
    rules.some((rule) => rule.length > COMMUNITY_RULE_MAX)
  ) {
    throw new Error(
      `Até ${COMMUNITY_RULES_MAX} regras, cada uma com até ${COMMUNITY_RULE_MAX} caracteres.`,
    );
  }
  // Mesmo filtro das mensagens: conteúdo sexual não entra; contato externo também não,
  // porque a comunidade é pública para todos os alunos.
  const verdict = analyzeMessage([name, description, ...rules].join('\n'));
  if (verdict.flags.length > 0) {
    throw new Error(
      'Nome, descrição ou regras têm conteúdo que não é permitido em comunidades.',
    );
  }
  return {
    name,
    description,
    icon: icon as CommunityIcon,
    goals: [...new Set(goals as StudyGoalId[])],
    rules,
  };
}

/** Endereço da comunidade (`/c/<slug>`): sem acento, minúsculas e hífens; o serviço desempata. */
export function communitySlug(name: string, suffix = 0): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50)
      .replace(/-+$/g, '') || 'comunidade';
  const slug = suffix > 0 ? `${base}-${suffix + 1}` : base;
  return slug.length >= 2 ? slug : `${slug}-c`;
}
