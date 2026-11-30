<script setup lang="ts">
// BR-STUDY-011: quanto do tempo de estudo seguido do plano já foi usado e quando recarrega.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api, type StudyTimeStatus } from '@/lib/api'
import { formatStudyDuration, rechargeLabel } from '@/lib/studyTime'

const status = ref<StudyTimeStatus | null>(null)
const percent = computed(() =>
  status.value?.limitSeconds
    ? Math.min(100, Math.round((status.value.usedSeconds / status.value.limitSeconds) * 100))
    : 0,
)

async function load(): Promise<void> {
  try {
    status.value = await api.getStudyTime()
  } catch {
    // Sem o status o card some; o servidor ainda aplica o limite.
  }
}

// Aba aberta por horas: ao voltar para ela o card mostra o uso e a recarga de agora.
function reloadWhenVisible(): void {
  if (document.visibilityState === 'visible') void load()
}

onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', reloadWhenVisible)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', reloadWhenVisible))
</script>

<template>
  <section
    v-if="status"
    class="rounded-[18px] border border-border bg-surface p-4"
    aria-labelledby="study-time-card-title"
    data-testid="study-time-card"
  >
    <div class="flex items-center justify-between gap-2">
      <h2
        id="study-time-card-title"
        class="flex items-center gap-2 text-sm font-extrabold text-text"
      >
        <i class="bi bi-hourglass-split text-accent" aria-hidden="true" />
        Tempo de estudo
      </h2>
      <span class="text-xs text-muted">
        {{
          status.limitSeconds === null
            ? `${formatStudyDuration(status.usedSeconds)} · sem limite`
            : `${formatStudyDuration(status.usedSeconds)} de ${formatStudyDuration(status.limitSeconds)}`
        }}
      </span>
    </div>
    <template v-if="status.limitSeconds !== null">
      <div
        class="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label="Tempo de estudo usado"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent"
      >
        <div
          class="h-full rounded-full transition-all"
          :class="status.blocked ? 'bg-danger' : 'bg-accent'"
          :style="{ width: `${percent}%` }"
        />
      </div>
      <p class="mt-2 text-xs" :class="status.blocked ? 'font-semibold text-danger' : 'text-muted'">
        <template v-if="status.blocked">
          Tempo esgotado. Recarrega {{ rechargeLabel(status) || 'em 3 horas' }}.
        </template>
        <template v-else>
          Restam {{ formatStudyDuration(status.remainingSeconds ?? 0) }}. Depois de 3 horas sem
          estudar, o tempo recarrega inteiro.
        </template>
      </p>
    </template>
  </section>
</template>
