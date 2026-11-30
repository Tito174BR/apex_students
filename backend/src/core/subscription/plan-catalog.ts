export type SubscriptionPlan = 'free' | 'pro' | 'apex';

export interface PlanLimits {
  objectives: number;
  activeSubjects: number | null;
  aiQuestionsPerDay: number | null;
  /** Orçamento de tokens de IA (entrada + saída) por mês civil de São Paulo. */
  aiTokensPerMonth: number;
  /** Tamanho máximo da resposta do tutor, em caracteres. */
  aiResponseMaxChars: number;
  /** Usos do apoio da página Aprender por dia (null = sem limite). */
  learningAssistPerDay: number | null;
  /** Conversas com o tutor guardadas na conta. */
  conversationHistory: number;
  /** Flashcards novos por dia (revisar não tem limite). */
  flashcardsPerDay: number;
  /** Pesquisas na web dos assuntos pessoais por mês civil de São Paulo (cada uma custa créditos do Firecrawl). */
  webResearchPerMonth: number;
  /** Documentos que o aluno pode manter na trilha como "Conteúdo pessoal" (BR-PERSONAL-008). */
  personalContents: number;
  /** Comunidades que a conta pode ter criado (BR-SOCIAL-015). */
  communitiesCreated: number;
  /**
   * Minutos de estudo seguidos no passo a passo (Trilha e Home) antes de recarregar
   * (BR-STUDY-011). Flashcards e jogos não contam.
   */
  studyMinutesPerWindow: number;
}

export interface PlanDefinition {
  id: SubscriptionPlan;
  name: string;
  /**
   * Mensalidade em centavos. Gratuito é 0; Pro e Apex vêm da versão comercial
   * ativa na Aurora Payments (null = sem preço publicado, não dá para assinar).
   */
  priceCents: number | null;
  featured: boolean;
  description: string;
  limits: PlanLimits;
  features: readonly string[];
}

export const PLAN_CATALOG: Readonly<Record<SubscriptionPlan, PlanDefinition>> =
  {
    free: {
      id: 'free',
      name: 'Gratuito',
      priceCents: 0,
      featured: false,
      description: 'O essencial para começar a estudar com IA.',
      limits: {
        objectives: 2,
        activeSubjects: 1,
        aiQuestionsPerDay: 10,
        aiTokensPerMonth: 100_000,
        aiResponseMaxChars: 500,
        learningAssistPerDay: 5,
        conversationHistory: 3,
        flashcardsPerDay: 5,
        webResearchPerMonth: 2,
        personalContents: 1,
        communitiesCreated: 1,
        studyMinutesPerWindow: 90,
      },
      features: [
        'Tutor IA com até 10 perguntas por dia',
        '100 mil tokens de IA por mês',
        'Respostas do tutor de até 500 caracteres',
        'Até 3 conversas salvas',
        'Apoio da página Aprender com limite diário leve',
        'Plano de estudos básico',
        'Banco de questões com acesso limitado',
        'Até 5 flashcards novos por dia, com revisão espaçada',
        'Uma matéria ativa por vez',
        'Até 2 pesquisas na web por mês nos assuntos pessoais (experimental)',
        '1 conteúdo pessoal importado na trilha (experimental)',
        'Até 1h30 de estudo seguido, recarregando em 3 horas',
      ],
    },
    pro: {
      id: 'pro',
      name: 'Pro',
      priceCents: null,
      featured: false,
      description: 'Mais profundidade para quem estuda todos os dias.',
      limits: {
        objectives: 4,
        activeSubjects: 5,
        aiQuestionsPerDay: null,
        aiTokensPerMonth: 300_000,
        aiResponseMaxChars: 1_000,
        learningAssistPerDay: null,
        conversationHistory: 10,
        flashcardsPerDay: 10,
        webResearchPerMonth: 5,
        personalContents: 2,
        communitiesCreated: 2,
        studyMinutesPerWindow: 240,
      },
      features: [
        'Tudo do Gratuito',
        'Tutor IA sem limite diário de perguntas',
        '300 mil tokens de IA por mês (3× o Gratuito)',
        'Respostas do tutor de até 1.000 caracteres',
        'Até 10 conversas salvas',
        'Apoio da página Aprender sem limite diário',
        'Plano de estudos adaptativo completo',
        'Até 10 flashcards novos por dia, com revisão espaçada',
        'Resumos e flashcards gerados por IA (em breve)',
        'Até cinco matérias ativas',
        'Simulados sem limite diário',
        'Até 5 pesquisas na web por mês nos assuntos pessoais (experimental)',
        'Até 2 conteúdos pessoais importados na trilha (experimental)',
        'Até 4 horas de estudo seguido, recarregando em 3 horas',
      ],
    },
    apex: {
      id: 'apex',
      name: 'Apex',
      priceCents: null,
      featured: true,
      description: 'Máxima personalização e prioridade de processamento.',
      limits: {
        objectives: 10,
        activeSubjects: null,
        aiQuestionsPerDay: null,
        aiTokensPerMonth: 600_000,
        aiResponseMaxChars: 2_000,
        learningAssistPerDay: null,
        conversationHistory: 30,
        flashcardsPerDay: 20,
        webResearchPerMonth: 10,
        personalContents: 3,
        communitiesCreated: 5,
        studyMinutesPerWindow: 360,
      },
      features: [
        'Tudo do Pro',
        'Matérias ativas sem limite de produto',
        '600 mil tokens de IA por mês (2× o Pro)',
        'Respostas do tutor de até 2.000 caracteres',
        'Até 30 conversas salvas',
        'Prioridade nas respostas da IA',
        'Até 20 flashcards novos por dia, com revisão espaçada',
        'Acompanhamento avançado de progresso',
        'Acesso antecipado a novas ferramentas',
        'Suporte prioritário',
        'Até 10 pesquisas na web por mês nos assuntos pessoais (experimental)',
        'Até 3 conteúdos pessoais importados na trilha (experimental)',
        'Até 6 horas de estudo seguido, recarregando em 3 horas',
      ],
    },
  };

export const SUBSCRIPTION_PLANS = Object.keys(
  PLAN_CATALOG,
) as SubscriptionPlan[];

export const MAX_OBJECTIVES_BY_PLAN: Readonly<
  Record<SubscriptionPlan, number>
> = {
  free: PLAN_CATALOG.free.limits.objectives,
  pro: PLAN_CATALOG.pro.limits.objectives,
  apex: PLAN_CATALOG.apex.limits.objectives,
};

export function isSubscriptionPlan(value: unknown): value is SubscriptionPlan {
  return (
    typeof value === 'string' &&
    SUBSCRIPTION_PLANS.includes(value as SubscriptionPlan)
  );
}

export function publicPlanCatalog(): PlanDefinition[] {
  return SUBSCRIPTION_PLANS.map((id) => PLAN_CATALOG[id]);
}
