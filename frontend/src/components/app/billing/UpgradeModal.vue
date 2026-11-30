<script setup lang="ts">
// Anúncio de plano pago dentro do app (limite de corações/IA, cartão do Agent). O pagamento em si
// é o SubscribeModal: o plano só muda quando o backend confirma com a Aurora Payments.
import { computed, nextTick, ref, watch } from 'vue'
import SubscribeModal from '@/components/app/billing/SubscribeModal.vue'
import { formatPlanPrice, useSubscription } from '@/composables/useSubscription'
import { api, type PlanDefinition } from '@/lib/api'
import { PLAN_LABELS } from '@/lib/planLabels'
import { UPGRADE_COPY } from '@/lib/upgradeCopy'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const plans = ref<PlanDefinition[]>([])
const { subscribing, subscribeOpen, openSubscribe } = useSubscription(plans)
const closeButton = ref<HTMLButtonElement | null>(null)
const failed = ref(false)

const copy = computed(() => (ui.upgradeReason ? UPGRADE_COPY[ui.upgradeReason] : null))
const target = computed(() => plans.value.find((p) => p.id === copy.value?.plan) ?? null)

watch(
  () => ui.upgradeReason,
  async (reason) => {
    if (!reason) return
    await nextTick()
    closeButton.value?.focus()
    if (plans.value.length) return
    try {
      plans.value = (await api.getPlans()).items
      failed.value = false
    } catch {
      failed.value = true
    }
  },
)

async function subscribe(): Promise<void> {
  if (!target.value) return
  ui.closeUpgrade()
  await openSubscribe(target.value)
}
</script>

<template>
  <div
    v-if="copy"
    class="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-3 sm:p-6"
    role="dialog"
    aria-modal="true"
    aria-labelledby="upgrade-title"
    data-testid="upgrade-modal"
    @keydown.esc="ui.closeUpgrade()"
  >
    <div
      class="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl"
    >
      <div
        class="grid place-items-center bg-gradient-to-br from-pop to-pop-2 px-6 py-8 text-on-pop"
      >
        <span class="grid h-20 w-20 place-items-center rounded-3xl bg-white/25 text-5xl">
          <i class="bi" :class="copy.icon" aria-hidden="true" />
        </span>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto p-6 text-center">
        <h2 id="upgrade-title" class="text-2xl font-extrabold tracking-[-0.03em] text-text">
          {{ copy.title }}
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">{{ copy.text }}</p>
        <p v-if="target" class="mt-4 text-sm font-bold text-text">
          Plano {{ PLAN_LABELS[target.id] }} · {{ formatPlanPrice(target) }}/mês
        </p>
        <p v-else-if="failed" class="mt-4 text-xs text-muted">
          Não deu para carregar os preços agora. Tente de novo em instantes.
        </p>
      </div>
      <div class="flex flex-col gap-2 border-t border-border p-4">
        <button
          type="button"
          class="cursor-pointer rounded-2xl bg-accent px-5 py-3.5 text-sm font-extrabold uppercase tracking-wide text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="!target"
          data-testid="upgrade-subscribe"
          @click="subscribe"
        >
          Conhecer o plano {{ PLAN_LABELS[copy.plan] }}
        </button>
        <button
          ref="closeButton"
          type="button"
          class="cursor-pointer rounded-2xl px-5 py-3 text-sm font-bold text-muted transition hover:bg-surface-2"
          data-testid="upgrade-dismiss"
          @click="ui.closeUpgrade()"
        >
          Agora não
        </button>
      </div>
    </div>
  </div>
  <SubscribeModal v-model:open="subscribeOpen" :plan="subscribing" />
</template>
