import { confirmAction } from '@/composables/useConfirm'
import { computed, ref, type Ref } from 'vue'
import type { PlanDefinition } from '@/lib/api'
import { displayCents } from '@/lib/planPrice'
import { PLAN_LABELS } from '@/lib/planLabels'
import { useAuthStore } from '@/stores/auth'
import { useBillingStore } from '@/stores/billing'
import { useUiStore } from '@/stores/ui'

const STATUS_LABEL: Record<string, string> = {
  AWAITING_PAYMENT: 'aguardando pagamento',
  ACTIVE: 'ativa',
  PAST_DUE: 'pagamento atrasado',
  CANCEL_PENDING: 'cancelando',
  CANCELED: 'cancelada',
  CREATING: 'sendo criada',
  UNCERTAIN: 'em verificação',
}

export const METHOD_LABEL: Record<string, string> = { PIX: 'Pix', CREDIT_CARD: 'Cartão de crédito' }

export function formatPlanPrice(plan: PlanDefinition): string {
  const cents = displayCents(plan)
  if (cents === 0) return 'R$ 0'
  if (cents === null) return 'Em breve'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

/**
 * Estado da assinatura que a página de planos e a aba "Plano e pagamentos" mostram. Quem decide
 * plano, preço e se o pagamento caiu é o backend (store `billing`); aqui só se formata e se abre
 * o modal de assinatura.
 */
export function useSubscription(plans: Ref<PlanDefinition[]>) {
  const auth = useAuthStore()
  const billing = useBillingStore()
  const ui = useUiStore()
  const subscribing = ref<PlanDefinition | null>(null)
  const subscribeOpen = ref(false)
  const cancelError = ref('')

  const currentPlan = computed(() => auth.plan)
  /** O plano atual vem do beta, não de uma assinatura. */
  const betaPlanActive = computed(
    () => auth.betaActive && currentPlan.value === auth.betaPlan && currentPlan.value !== 'free',
  )
  const betaPlanLabel = computed(() => PLAN_LABELS[auth.betaPlan])
  const betaUntil = computed(() =>
    auth.betaExpiresAt ? new Date(auth.betaExpiresAt).toLocaleDateString('pt-BR') : '',
  )

  const statusLabel = computed(() =>
    billing.subscription
      ? (STATUS_LABEL[billing.subscription.status] ?? billing.subscription.status.toLowerCase())
      : '',
  )
  // paidUntil é o fim exclusivo (próximo vencimento): o último dia com acesso é a véspera.
  const paidUntilLabel = computed(() => {
    if (!billing.subscription?.paidUntil) return ''
    const last = new Date(`${billing.subscription.paidUntil}T12:00:00`)
    last.setDate(last.getDate() - 1)
    return last.toLocaleDateString('pt-BR')
  })
  const subscriptionPlanName = computed(
    () => plans.value.find((p) => p.id === billing.subscription?.plan)?.name ?? '',
  )
  /** Plano da cobrança pendente, para retomar o pagamento. */
  const pendingPlan = computed(() =>
    billing.awaitingPayment
      ? (plans.value.find((p) => p.id === billing.subscription?.plan) ?? null)
      : null,
  )

  /** Rótulo do botão para quem já tem conta. */
  function accountCta(plan: PlanDefinition): string {
    if (plan.id === currentPlan.value)
      return betaPlanActive.value ? 'Seu plano (beta)' : 'Seu plano atual'
    if (plan.id === 'free') return 'Incluído na sua conta'
    if (plan.priceCents === null) return 'Assinatura em breve'
    if (pendingPlan.value?.id === plan.id) return 'Continuar pagamento'
    return `Assinar ${plan.name}`
  }

  function canSubscribe(plan: PlanDefinition): boolean {
    return plan.id !== 'free' && plan.id !== currentPlan.value && plan.priceCents !== null
  }

  async function openSubscribe(plan: PlanDefinition): Promise<void> {
    subscribing.value = plan
    // Retomar um PIX pendente do mesmo plano mostra direto o QR Code.
    if (
      billing.awaitingPayment &&
      billing.subscription?.plan === plan.id &&
      billing.subscription.method === 'PIX' &&
      !billing.pix
    ) {
      await billing.loadPix()
    }
    subscribeOpen.value = true
  }

  async function cancelSubscription(): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Cancelar a assinatura?',
      message: 'O acesso continua até o fim do período já pago.',
      confirmLabel: 'Cancelar assinatura',
      cancelLabel: 'Manter',
      danger: true,
    })
    if (!confirmed) return
    cancelError.value = ''
    const result = await billing.cancel()
    if (!result.ok) cancelError.value = result.error
    else ui.toast('Assinatura cancelada')
  }

  return {
    subscribing,
    subscribeOpen,
    cancelError,
    currentPlan,
    betaPlanActive,
    betaPlanLabel,
    betaUntil,
    statusLabel,
    paidUntilLabel,
    subscriptionPlanName,
    pendingPlan,
    accountCta,
    canSubscribe,
    openSubscribe,
    cancelSubscription,
  }
}
