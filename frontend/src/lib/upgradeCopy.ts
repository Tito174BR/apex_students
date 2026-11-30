import type { PaidPlan } from '@/lib/api'

/** Onde o aluno vê o anúncio de plano pago. Textos e plano-alvo ficam aqui, num lugar só. */
export type UpgradeReason = 'personal-contents' | 'hearts' | 'ai-quota' | 'tutor' | 'flashcards'

interface UpgradeCopy {
  icon: string
  title: string
  text: string
  /** Plano que resolve o problema; o servidor continua sendo quem confirma o pagamento. */
  plan: PaidPlan
}

// ATENÇÃO: os números abaixo são copiados do `PLAN_CATALOG` do backend (docs/PLANOS_E_LIMITES.md e
// BETA_BENEFITS em planLabels.ts): conteúdos pessoais 1/2/3, corações 35/70/120 por semana, tutor
// com 1.000/2.000 caracteres, flashcards novos 10/20 por dia. Mudou o catálogo, mude aqui também.
export const UPGRADE_COPY: Record<UpgradeReason, UpgradeCopy> = {
  'personal-contents': {
    icon: 'bi-stars',
    title: 'Você sabia?',
    text: 'Com o plano Apex você pode ter até 3 conteúdos completamente personalizados, montados a partir dos seus próprios materiais.',
    plan: 'apex',
  },
  hearts: {
    icon: 'bi-heart-fill',
    title: 'Seus corações acabaram',
    text: 'No plano Pro são 70 corações por semana (o gratuito tem 35) para gerar questionários com IA sem esperar a renovação.',
    plan: 'pro',
  },
  'ai-quota': {
    icon: 'bi-lightning-charge-fill',
    title: 'Você estudou muito hoje!',
    text: 'O Pro tira o limite diário do tutor e libera respostas maiores. Volte a estudar agora, sem esperar.',
    plan: 'pro',
  },
  tutor: {
    icon: 'bi-chat-dots-fill',
    title: 'Quer mais do seu tutor?',
    text: 'No plano Pro o tutor de IA não tem limite diário e responde com até 1.000 caracteres.',
    plan: 'pro',
  },
  flashcards: {
    icon: 'bi-collection-fill',
    title: 'Mais flashcards, mais memória',
    text: 'Com o Pro você cria até 10 flashcards novos por dia; no Apex, até 20.',
    plan: 'pro',
  },
}

/** Códigos de erro da API que abrem o anúncio sozinhos. */
export const UPGRADE_ERROR_REASONS: Record<string, UpgradeReason> = {
  AI_HEARTS_EMPTY: 'hearts',
  AI_QUOTA_EXCEEDED: 'ai-quota',
}
