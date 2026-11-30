<script setup lang="ts">
// Histórico de cobranças da assinatura. O servidor decide o estado de cada
// cobrança; o comprovante oficial é a página da Asaas (URL filtrada no backend).
import { onMounted, ref } from 'vue'
import LoadError from '@/components/ui/LoadError.vue'
import SkeletonBlock from '@/components/ui/SkeletonBlock.vue'
import { api, type PaymentHistoryItem } from '@/lib/api'

const items = ref<PaymentHistoryItem[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')

const STATE_LABEL: Record<string, string> = {
  PENDING: 'Aguardando',
  REQUIRES_ACTION: 'Aguardando',
  PAID: 'Pago',
  OVERDUE: 'Atrasado',
  CANCELED: 'Cancelado',
  REFUNDED: 'Estornado',
  CHARGEBACK: 'Contestado',
  FAILED: 'Falhou',
}
const PLAN_LABEL: Record<string, string> = { pro: 'Pro', apex: 'Apex' }
const METHOD_LABEL: Record<string, string> = { PIX: 'PIX', CREDIT_CARD: 'Cartão' }

const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
// Meio-dia evita que o fuso desloque a data YYYY-MM-DD para o dia anterior.
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR')

async function load(): Promise<void> {
  status.value = 'loading'
  try {
    items.value = (await api.getMySubscriptionPayments()).items
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}

onMounted(load)
</script>

<template>
  <section class="mx-5 mb-8" aria-labelledby="payments-title">
    <h2 id="payments-title" class="mb-3 text-base font-extrabold">Meus pagamentos</h2>

    <div v-if="status === 'loading'" class="flex flex-col gap-2" aria-busy="true">
      <SkeletonBlock v-for="n in 3" :key="n" class="h-14 w-full rounded-xl" />
    </div>

    <LoadError
      v-else-if="status === 'error'"
      compact
      message="Não foi possível carregar seus pagamentos agora."
      @retry="load"
    />

    <p v-else-if="!items.length" class="text-sm text-muted">Nenhuma cobrança ainda.</p>

    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="p in items"
        :key="p.id"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3"
        data-testid="payment-row"
      >
        <div class="min-w-0">
          <p class="text-sm font-bold text-text">
            {{ PLAN_LABEL[p.plan] ?? p.plan }} · {{ money(p.amountCents) }}
            <span class="ml-1 text-xs font-semibold text-muted">
              {{ STATE_LABEL[p.state] ?? p.state }}
            </span>
          </p>
          <p class="text-xs text-muted">
            {{ METHOD_LABEL[p.method] ?? p.method }} ·
            <template v-if="p.paidAt">pago em {{ day(p.paidAt) }}</template>
            <template v-else>vence em {{ day(p.dueDate) }}</template>
          </p>
        </div>
        <a
          v-if="p.receiptUrl"
          :href="p.receiptUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-xs font-bold text-accent hover:underline"
        >
          Comprovante<span class="sr-only"> (abre em nova aba)</span>
          <i class="bi bi-box-arrow-up-right" aria-hidden="true" />
        </a>
      </li>
    </ul>
  </section>
</template>
