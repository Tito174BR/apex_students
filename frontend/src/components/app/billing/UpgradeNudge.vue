<script setup lang="ts">
// Cartão de anúncio de plano pago dentro de uma página. Some para quem já tem o plano que resolve.
import { computed } from 'vue'
import { PLAN_LABELS } from '@/lib/planLabels'
import { UPGRADE_COPY, type UpgradeReason } from '@/lib/upgradeCopy'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ reason: UpgradeReason }>()
const auth = useAuthStore()
const ui = useUiStore()
const RANK = { free: 0, pro: 1, apex: 2 } as const
const copy = computed(() => UPGRADE_COPY[props.reason])
const visible = computed(() => RANK[auth.plan] < RANK[copy.value.plan])
</script>

<template>
  <aside
    v-if="visible"
    class="flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-r from-pop to-pop-2 p-4 text-on-pop shadow-md sm:p-5"
    data-testid="upgrade-nudge"
  >
    <span class="grid h-14 w-14 flex-none place-items-center rounded-2xl bg-white/25 text-3xl">
      <i class="bi" :class="copy.icon" aria-hidden="true" />
    </span>
    <div class="min-w-0 flex-1 basis-56">
      <p class="text-base font-extrabold">{{ copy.title }}</p>
      <p class="mt-0.5 text-sm font-medium opacity-90">{{ copy.text }}</p>
    </div>
    <button
      type="button"
      class="cursor-pointer rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold uppercase tracking-wide text-black transition hover:brightness-95"
      @click="ui.openUpgrade(reason)"
    >
      Ver plano {{ PLAN_LABELS[copy.plan] }}
    </button>
  </aside>
</template>
