<script setup lang="ts">
// Corações das questões geradas por IA: quantos restam e quando renovam (toda semana).
// O saldo e a regra vêm do servidor (BR-AI-008); aqui só se mostra.
import { computed, onMounted } from 'vue'
import { useHeartsStore } from '@/stores/hearts'
import { untilRenewal } from '@/lib/heartsFormat'

const hearts = useHeartsStore()
onMounted(() => void hearts.load())

const status = computed(() => hearts.status)
const label = computed(() => {
  const s = status.value
  if (!s) return ''
  return `${s.hearts} de ${s.max} corações. Renovam ${untilRenewal(s.renewsAt)}.`
})
</script>

<template>
  <span
    v-if="status"
    class="inline-flex items-center gap-1.5 text-[length:calc(11px*var(--font-scale,1))] text-muted"
    role="status"
    :aria-label="label"
    data-testid="hearts-badge"
  >
    <i
      class="bi"
      :class="status.hearts > 0 ? 'bi-heart-fill text-danger' : 'bi-heart text-muted/60'"
      aria-hidden="true"
    />
    <span>{{ status.hearts }}/{{ status.max }} · renovam {{ untilRenewal(status.renewsAt) }}</span>
  </span>
</template>
