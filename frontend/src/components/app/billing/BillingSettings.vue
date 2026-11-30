<script setup lang="ts">
// Aba "Plano e pagamentos" dos ajustes: plano atual, assinatura, formas de pagamento, planos e
// histórico. Tudo vem do backend (store billing); o modal de assinatura escolhe Pix ou cartão.
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import LoadError from '@/components/ui/LoadError.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import PaymentHistory from '@/components/app/billing/PaymentHistory.vue'
import SubscribeModal from '@/components/app/billing/SubscribeModal.vue'
import { METHOD_LABEL, formatPlanPrice, useSubscription } from '@/composables/useSubscription'
import { api, type PlanDefinition } from '@/lib/api'
import { PLAN_LABELS } from '@/lib/planLabels'
import { displayCents } from '@/lib/planPrice'
import { useBillingStore } from '@/stores/billing'
import { useUiStore } from '@/stores/ui'

/** Avisa os ajustes que o modal de assinatura está aberto (o Esc fecha só ele). */
const dialogOpen = defineModel<boolean>('dialogOpen', { default: false })

const ui = useUiStore()
const billing = useBillingStore()
const plans = ref<PlanDefinition[]>([])
const plansStatus = ref<'loading' | 'ready' | 'error'>('loading')
const {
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
} = useSubscription(plans)

const cardClass = 'rounded-xl border border-border bg-surface-2/50 p-4'
const buttonClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-extrabold text-text transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60'
const primaryClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-extrabold text-on-accent shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60'

async function loadPlans(): Promise<void> {
  plansStatus.value = 'loading'
  try {
    plans.value = (await api.getPlans()).items
    plansStatus.value = 'ready'
  } catch {
    plansStatus.value = 'error'
  }
}

async function subscribe(plan: PlanDefinition): Promise<void> {
  await openSubscribe(plan)
  dialogOpen.value = true
}

function onSubscribeOpen(value: boolean): void {
  subscribeOpen.value = value
  dialogOpen.value = value
}

onMounted(() => {
  void loadPlans()
  void billing.load()
})
</script>

<template>
  <div class="max-w-3xl space-y-5" data-testid="billing-settings">
    <div :class="cardClass">
      <p class="text-xs font-bold text-muted">Seu plano</p>
      <p class="mt-1 text-lg font-extrabold text-text" data-testid="billing-current-plan">
        {{ PLAN_LABELS[currentPlan] }}
        <span v-if="betaPlanActive" class="text-xs font-bold text-pop-2">(beta)</span>
      </p>
      <p v-if="betaPlanActive" class="mt-1 text-xs text-muted">
        Você está no {{ betaPlanLabel }} do beta, de graça até {{ betaUntil }}. Depois volta ao
        plano que você tiver assinado.
      </p>

      <SkeletonBlock
        v-if="billing.status === 'loading' && !billing.subscription"
        class="mt-3 h-12"
      />
      <p v-else-if="billing.status === 'error'" role="alert" class="mt-3 text-xs text-danger">
        Não foi possível consultar sua assinatura.
        <button type="button" class="ms-1 font-bold underline" @click="billing.load()">
          Tentar de novo
        </button>
      </p>
      <template v-else-if="billing.subscription">
        <dl class="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt class="text-xs font-bold text-muted">Assinatura</dt>
            <dd class="text-text">{{ subscriptionPlanName }} · {{ statusLabel }}</dd>
          </div>
          <div>
            <dt class="text-xs font-bold text-muted">Forma de pagamento</dt>
            <dd class="text-text" data-testid="billing-method">
              {{ METHOD_LABEL[billing.subscription.method] ?? billing.subscription.method }}
            </dd>
          </div>
          <div>
            <dt class="text-xs font-bold text-muted">Acesso até</dt>
            <dd class="text-text">
              {{
                billing.subscription.hasAccess && paidUntilLabel
                  ? paidUntilLabel
                  : 'Liberado quando o pagamento for confirmado'
              }}
            </dd>
          </div>
        </dl>
        <p v-if="billing.syncFailed" class="mt-2 text-xs text-muted">
          Não conseguimos consultar o serviço de pagamentos agora; mostrando o último estado salvo.
        </p>
        <p v-if="cancelError" role="alert" class="mt-2 text-xs font-bold text-danger">
          {{ cancelError }}
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            v-if="pendingPlan"
            type="button"
            :class="primaryClass"
            data-testid="billing-pay"
            @click="subscribe(pendingPlan)"
          >
            <i class="bi bi-credit-card" aria-hidden="true" /> Pagar agora
          </button>
          <button
            v-if="billing.awaitingPayment"
            type="button"
            :class="buttonClass"
            :disabled="billing.status === 'loading'"
            @click="billing.load()"
          >
            Verificar pagamento
          </button>
          <button
            v-if="billing.canCancel"
            type="button"
            :class="buttonClass"
            :disabled="billing.submitting"
            data-testid="billing-cancel"
            @click="cancelSubscription"
          >
            Cancelar assinatura
          </button>
        </div>
      </template>
      <p v-else class="mt-2 text-xs text-muted">Você não tem assinatura paga.</p>
    </div>

    <section aria-labelledby="billing-plans-title">
      <h4 id="billing-plans-title" class="mb-2 text-sm font-extrabold text-text">Planos</h4>
      <p class="mb-3 text-xs text-muted">
        <i class="bi bi-qr-code" aria-hidden="true" /> Pix ou
        <i class="bi bi-credit-card" aria-hidden="true" /> cartão de crédito: você escolhe ao
        assinar. Cobrança mensal.
      </p>
      <LoadError v-if="plansStatus === 'error'" @retry="loadPlans" />
      <SkeletonBlock v-else-if="plansStatus === 'loading'" class="h-24" />
      <ul v-else class="grid gap-3 sm:grid-cols-3">
        <li
          v-for="plan in plans"
          :key="plan.id"
          :class="[cardClass, plan.id === currentPlan ? 'ring-2 ring-accent' : '']"
          data-testid="billing-plan"
        >
          <p class="font-extrabold text-text">{{ plan.name }}</p>
          <p class="text-sm text-text">
            {{ formatPlanPrice(plan) }}
            <span v-if="displayCents(plan)" class="text-xs text-muted">/mês</span>
          </p>
          <button
            v-if="canSubscribe(plan)"
            type="button"
            :class="[primaryClass, 'mt-3']"
            data-testid="billing-subscribe"
            @click="subscribe(plan)"
          >
            {{ accountCta(plan) }}
          </button>
          <p v-else class="mt-3 text-xs font-bold text-muted">{{ accountCta(plan) }}</p>
        </li>
      </ul>
      <RouterLink
        to="/planos"
        class="mt-2 inline-block text-xs font-bold text-accent no-underline"
        @click="ui.closeSettings()"
      >
        Comparar tudo o que cada plano inclui
      </RouterLink>
    </section>

    <PaymentHistory v-if="billing.subscription" />

    <SubscribeModal :open="subscribeOpen" :plan="subscribing" @update:open="onSubscribeOpen" />
  </div>
</template>
